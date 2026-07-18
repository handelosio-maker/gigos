import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { activities, gigs } from "../db/schema";
import { claudePrompt } from "../llm-cli";
import { extractJsonObject, validateProposalGrade, type ProposalGrade } from "./grade-schema";
import { pitchDir, resolveBrief } from "./generate";
import { htmlToText } from "./text";

/**
 * Proposal grader (GIGOS-001 §5) — scores the generated proposal against the
 * live brief on the five win dimensions and stores actionable,
 * truth-preserving improvements. The stored improvements are fed back into
 * the NEXT generation for this gig (see generate.ts), closing the loop.
 */

const MODEL = "claude-sonnet-5";

const GRADE_SYSTEM = `You are a busy client who posted a freelance brief and is skimming proposals, combined with an experienced freelance mentor. Grade how likely the PROPOSAL is to win the CLIENT BRIEF. Be harsh but fair — a template proposal scores in the 40s; only a proposal a client would reply to on first read scores 80+.

Scoring dimensions (0–100 each):
- clarity: instantly understandable — clean structure, plain language, no filler
- relevance: speaks to the brief's actual problem in its own vocabulary; strongest relevant proof up front
- pricing: the price/rate is justified against the outcome and aligned with the stated budget and rate type
- scope: deliverables are concrete and bounded — the client knows exactly what they get (and what they don't)
- cta: one specific, low-friction next step a busy client can act on
overall is your holistic will-this-win verdict (not an average).

Improvements must be ACTIONABLE and TRUTH-PRESERVING: reframing, reordering, emphasizing, cutting, or surfacing existing facts and truthful proof only. NEVER advise adding projects, clients, results, or skills the freelancer does not have. Note truthful gaps as red_flags instead.

Respond with ONLY a raw JSON object — no markdown fences, no prose — shaped exactly:
{"overall": number, "subscores": {"clarity": number, "relevance": number, "pricing": number, "scope": number, "cta": number}, "matched_keywords": string[], "missing_keywords": string[], "red_flags": string[], "improvements": string[] (3-8 items), "verdict": "one sentence"}`;

/** Write a grade to the card + timeline. Deliberately does NOT bump
 * lastActivityAt — grading is bookkeeping, not correspondence, and must not
 * silence the overdue/silent-days alerts. Also used by the refine loop when
 * restoring the best round. */
export async function persistGrade(
  gigId: string,
  grade: ProposalGrade,
  activityTitle: string,
): Promise<void> {
  const now = new Date();
  await db
    .update(gigs)
    .set({ proposalGrade: grade, proposalGradedAt: now, updatedAt: now })
    .where(eq(gigs.id, gigId))
    .run();
  await db
    .insert(activities)
    .values({
      id: randomUUID(),
      gigId,
      type: "note",
      title: activityTitle,
      body: grade.verdict,
      occurredAt: now,
      source: "system",
    })
    .run();
}

export async function gradeProposal(
  gigId: string,
  opts: { brief?: string } = {},
): Promise<ProposalGrade> {
  const gig = await db.select().from(gigs).where(eq(gigs.id, gigId)).get();
  if (!gig) throw new Error("Gig not found");

  let proposalHtml: string;
  try {
    proposalHtml = await readFile(path.join(pitchDir(gigId), "proposal.html"), "utf-8");
  } catch {
    throw new Error("No generated proposal found — generate the proposal first.");
  }
  const brief = opts.brief ?? (await resolveBrief(gig));

  const prompt = `TARGET
Client: ${gig.client}
Gig: ${gig.gigTitle}
${gig.budget ? `Stated budget: ${gig.budget}` : ""}

CLIENT BRIEF (from the live posting)
${brief}

PROPOSAL (as plain text)
${htmlToText(proposalHtml)}

Grade the proposal now.`;

  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const nudge =
      attempt === 0
        ? ""
        : `\n\nYour previous output was invalid (${lastError}). Output ONLY the raw JSON object this time.`;
    let reply: string;
    try {
      reply = await claudePrompt({ model: MODEL, system: GRADE_SYSTEM, prompt: prompt + nudge });
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      continue;
    }
    try {
      const parsed = validateProposalGrade(JSON.parse(extractJsonObject(reply)));
      const grade: ProposalGrade = {
        ...parsed,
        graded_at: new Date().toISOString(),
        model: MODEL,
      };
      await persistGrade(gigId, grade, `Proposal graded ${grade.overall}/100 vs live brief`);
      return grade;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`grading failed: ${lastError}`);
}
