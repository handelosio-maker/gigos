import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { activities, gigs, type Gig } from "../db/schema";
import {
  BUDGET_FIT_META,
  ENGAGEMENT_META,
  RATE_TYPE_META,
  type BudgetFit,
  type Engagement,
  type RateType,
} from "../constants";
import { claudePrompt } from "../llm-cli";
import type { ProposalGrade } from "./grade-schema";
import { fetchBrief } from "./brief";
import { renderPdf, pdfPageCount } from "./pdf";
import { clampText, companySlug, extractHtmlDocument, htmlToText } from "./text";

/**
 * Proposal Studio (GIGOS-001 §5) — tailored client proposal for one gig.
 * Base profile (canonical HTML — skills, past work, results) + live brief
 * text → one claude-cli call → A4 PDF in pitches/<gigId>/ →
 * pitch_variant/proposal_pdf_path/is_proposal_ready updated.
 * TRUTH CONSTRAINT: the model may re-order/re-phrase/emphasize/cut, never
 * invent past work, clients, results, or skills — enforced in the system prompt.
 */

const MODEL = "claude-sonnet-5";
// full-document generation regularly outruns the email pipeline's 300s default
const PITCH_CLI_TIMEOUT_MS = 480_000;
/**
 * Who is bidding. Read from gigos.profile.json (copy gigos.profile.example.json):
 * `name` signs the proposal, `profilePath` points at the résumé / base profile
 * (HTML, Markdown or plain text) whose facts the writer may use. Env
 * PITCH_BASE_PROFILE / KIT_BASE_RESUME still override the path.
 */
interface BidderProfile {
  name: string;
  profilePath: string;
}
async function loadBidderProfile(): Promise<BidderProfile> {
  const file = process.env.GIGOS_PROFILE ?? path.join(process.cwd(), "gigos.profile.json");
  let raw: { name?: string; profilePath?: string } = {};
  try {
    raw = JSON.parse(await readFile(file, "utf-8"));
  } catch {
    // no profile yet — the error below says what to do
  }
  const envPath = process.env.PITCH_BASE_PROFILE ?? process.env.KIT_BASE_RESUME;
  const profilePath = envPath ?? raw.profilePath;
  if (!profilePath)
    throw new Error(
      "No base profile — set profilePath in gigos.profile.json to your résumé or profile file (HTML, Markdown or text).",
    );
  return {
    name: raw.name?.trim() || "the freelancer",
    profilePath: profilePath.startsWith("~") ? path.join(process.env.HOME ?? "", profilePath.slice(1)) : profilePath,
  };
}

export function pitchDir(gigId: string): string {
  // PITCH_DIR=pitches-demo in demo mode keeps demo artifacts out of the real pitches/.
  return path.join(process.cwd(), process.env.PITCH_DIR || "pitches", gigId);
}

const proposalSystem = (name: string) => `You write a one-page client proposal for a freelance gig as a complete HTML document. Hard rules:
- Output ONLY a complete HTML document (doctype to </html>). No prose around it, no markdown fences.
- Use the exact <style> skeleton provided in the prompt (A4 @page, clean typography). You may only fill <body>.
- Structure, in order: (1) a 2–3 sentence HOOK that names the client's actual problem in the brief's own words and the single strongest relevant result from the freelancer's profile; (2) APPROACH — how the work gets done, concrete and brief-specific, never generic method-speak; (3) DELIVERABLES & SCOPE — a tight bullet list of exactly what is included (and one line of what is NOT, when the brief invites scope creep); (4) TIMELINE — realistic phases with durations; (5) INVESTMENT — the price or rate, justified in one or two sentences against the value/outcome, aligned to the stated budget and rate type; (6) CALL TO ACTION — one plain sentence proposing the specific next step (call, kickoff date, or reply).
- 320–450 words of body text. Direct, specific, zero clichés ("I am writing to express…" is banned). Write like a strong human writer: plain verbs, concrete nouns, real numbers, varied sentence rhythm. Banned words/phrases: leverage(d), spearheaded, passionate, dynamic, synergy, results-driven, proven track record, utilize, delve, showcase, cutting-edge, fast-paced environment, thrilled, excited.
- Ground EVERY claim in the profile facts provided. NEVER invent clients, projects, results, tools, or skills the freelancer does not have. Re-phrasing, re-ordering, emphasizing, and cutting are allowed; fabricating is not.
- Sign off "${name}" with the contact line from the profile facts.`;

function proposalPrompt(
  profileFacts: string,
  brief: string,
  target: string,
  dateLine: string,
): string {
  return `TARGET GIG
${target}

TODAY'S DATE
${dateLine}

STYLE SKELETON (use exactly this <style>, put the proposal in <body>)
<style>
  @page { size: A4; margin: 20mm 22mm; }
  body { font-family: "Segoe UI", Calibri, Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1b1b1b; margin: 0; }
  .head { margin-bottom: 12px; }
  .head .name { font-size: 14pt; font-weight: 600; }
  .head .meta { font-size: 9.5pt; color: #444; }
  h2 { font-size: 11pt; margin: 14px 0 6px; }
  p { margin: 0 0 8px; }
  ul { margin: 0 0 8px 18px; padding: 0; }
  li { margin: 0 0 4px; }
  .price { font-weight: 600; }
  .signoff { margin-top: 14px; }
</style>

CLIENT BRIEF (fetched from the live posting / pasted by the freelancer)
${brief}

FREELANCER PROFILE FACTS (the only source of truth about the freelancer)
${profileFacts}

Write the proposal HTML now.`;
}

function condensePrompt(proposalHtml: string): string {
  return `This proposal renders to MORE than one A4 page with its own CSS. Shorten the body text by roughly 15% — cut the least load-bearing sentences first, tighten phrasing — changing nothing else about the markup or style. Keep all six sections. Output ONLY the complete HTML document.

${proposalHtml}`;
}

export interface ProposalResult {
  dir: string;
  pitchVariant: string;
  proposalPages: number;
  warnings: string[];
  files: string[];
  grade: ProposalGrade | null;
}

async function loadGig(gigId: string): Promise<Gig> {
  const gig = await db.select().from(gigs).where(eq(gigs.id, gigId)).get();
  if (!gig) throw new Error("Gig not found");
  return gig;
}

/** Brief text: the live posting, falling back to the card's notes (shared with the grader). */
export async function resolveBrief(
  gig: Pick<Gig, "briefUrl" | "proposalUrl" | "notes">,
): Promise<string> {
  let brief = "";
  const briefSource = gig.briefUrl || gig.proposalUrl;
  if (briefSource) {
    try {
      brief = await fetchBrief(briefSource);
    } catch {
      brief = "";
    }
  }
  if (!brief && gig.notes) brief = clampText(gig.notes, 12_000);
  if (!brief)
    throw new Error(
      "No brief available — add a brief URL that still resolves, or paste the brief into Notes.",
    );
  return brief;
}

export async function generateProposal(gigId: string): Promise<ProposalResult> {
  const gig = await loadGig(gigId);
  const bidder = await loadBidderProfile();
  const baseHtml = await readFile(bidder.profilePath, "utf-8");
  const brief = await resolveBrief(gig);

  const budgetFitLabel = BUDGET_FIT_META[gig.budgetFit as BudgetFit]?.label ?? gig.budgetFit;
  // Feedback loop: the previous grade's improvements steer this run.
  const prior = gig.proposalGrade as ProposalGrade | null;
  const feedback = prior?.improvements?.length
    ? `\n\nPRIOR GRADER FEEDBACK on the last version of this proposal — address each point truthfully where possible (reframe/reorder/emphasize existing facts only, never fabricate):\n${prior.improvements.map((s, i) => `${i + 1}. ${s}`).join("\n")}`
    : "";
  const target =
    [
      `Client: ${gig.client}`,
      `Gig: ${gig.gigTitle}`,
      gig.budget ? `Stated budget: ${gig.budget}` : null,
      gig.rateType
        ? `Rate type: ${RATE_TYPE_META[gig.rateType as RateType]?.label ?? gig.rateType}`
        : null,
      `Budget fit: ${budgetFitLabel}`,
      gig.engagement
        ? `Engagement: ${ENGAGEMENT_META[gig.engagement as Engagement]?.label ?? gig.engagement}`
        : null,
      gig.location ? `Location: ${gig.location}` : null,
    ]
      .filter(Boolean)
      .join("\n") + feedback;

  const warnings: string[] = [];
  const dateLine = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // 1 · tailored proposal, with one condense retry if it overflows one page
  let proposalHtml = extractHtmlDocument(
    await claudePrompt({
      model: MODEL,
      system: proposalSystem(bidder.name),
      prompt: proposalPrompt(clampText(htmlToText(baseHtml), 8_000), brief, target, dateLine),
      timeoutMs: PITCH_CLI_TIMEOUT_MS,
    }),
  );
  let proposalPdf = await renderPdf(proposalHtml);
  let proposalPages = await pdfPageCount(proposalPdf);
  if (proposalPages > 1) {
    proposalHtml = extractHtmlDocument(
      await claudePrompt({
        model: MODEL,
        system: proposalSystem(bidder.name),
        prompt: condensePrompt(proposalHtml),
        timeoutMs: PITCH_CLI_TIMEOUT_MS,
      }),
    );
    proposalPdf = await renderPdf(proposalHtml);
    proposalPages = await pdfPageCount(proposalPdf);
    if (proposalPages > 1)
      warnings.push(`proposal is still ${proposalPages} pages after condensing — trim manually`);
  }

  // 2 · persist files + DB
  const dir = pitchDir(gig.id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "proposal.html"), proposalHtml);
  await writeFile(path.join(dir, "proposal.pdf"), proposalPdf);

  const pitchVariant = `${companySlug(gig.client)}-${new Date().toISOString().slice(0, 10)}`;
  const now = new Date();
  await db
    .update(gigs)
    .set({
      pitchVariant,
      proposalPdfPath: `pitches/${gig.id}/proposal.pdf`,
      isProposalReady: true,
      lastActivityAt: now,
      updatedAt: now,
    })
    .where(eq(gigs.id, gig.id))
    .run();
  await db
    .insert(activities)
    .values({
      id: randomUUID(),
      gigId: gig.id,
      type: "note",
      title: "Proposal generated — tailored to the brief",
      body: warnings.length ? warnings.join("; ") : null,
      occurredAt: now,
      source: "system",
    })
    .run();

  // 3 · grade the fresh proposal vs the same brief (non-fatal — it stands either way)
  let grade: ProposalGrade | null = null;
  try {
    const { gradeProposal } = await import("./grade");
    grade = await gradeProposal(gig.id, { brief });
  } catch {
    warnings.push("grading failed — press Grade on the card to retry");
  }

  return {
    dir,
    pitchVariant,
    proposalPages,
    warnings,
    files: ["proposal.pdf", "proposal.html"],
    grade,
  };
}
