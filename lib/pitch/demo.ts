import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { activities, gigs } from "../db/schema";
import type { ProposalGrade } from "./grade-schema";
import { pitchDir } from "./generate";
import { renderPdf } from "./pdf";
import { companySlug } from "./text";

/**
 * Demo-mode proposal (PITCH_DEMO=1, set by `npm run demo`). Builds a one-page
 * proposal from the gig's own fields in about a second instead of the 4–9
 * minute Claude CLI loop, so Proposal Studio cannot stall on stage. It writes
 * the same artifacts (proposal.html/.pdf) and DB fields as the live path, and
 * the grade is marked with model "demo-template". Never used outside demo mode.
 */

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Deterministic 78–92 subscores from the gig id: stable across re-runs. */
export function demoGrade(gigId: string, fitScore: number | null): ProposalGrade {
  let h = 0;
  for (const ch of gigId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const base = 78 + Math.min(8, Math.max(0, Math.round(((fitScore ?? 75) - 60) / 4)));
  const pick = (i: number) => Math.min(95, base + ((h >> (i * 3)) % 7));
  const subscores = { clarity: pick(0), relevance: pick(1), pricing: pick(2), scope: pick(3), cta: pick(4) };
  const vals = Object.values(subscores);
  return {
    overall: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    subscores,
    matched_keywords: [],
    missing_keywords: [],
    red_flags: [],
    improvements: ["Add one line of proof from a similar project."],
    verdict: "Clear, scoped and priced; ready to send after a final read.",
    graded_at: new Date().toISOString(),
    model: "demo-template",
  };
}

export function demoProposalHtml(g: {
  client: string;
  gigTitle: string;
  budget: string | null;
}): string {
  const investment = g.budget ? esc(g.budget) : "Fixed price, agreed after a 20-minute scoping call";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body{font-family:Helvetica,Arial,sans-serif;color:#1F2733;margin:48px 56px;font-size:12.5px;line-height:1.55}
  h1{font-size:22px;margin:0 0 4px} .sub{color:#6B7686;margin-bottom:22px}
  h2{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#B8962A;margin:18px 0 6px}
  .bar{height:4px;background:#D4AF37;border-radius:4px;margin-bottom:22px;width:72px}
  ul{margin:0;padding-left:18px}
</style></head><body>
<h1>${esc(g.gigTitle)}</h1>
<div class="sub">Proposal for ${esc(g.client)}</div><div class="bar"></div>
<h2>Hook</h2><p>You need ${esc(g.gigTitle.toLowerCase())} delivered cleanly and on time. I have shipped this kind of work before and can start next week.</p>
<h2>Approach</h2><p>Week 1: confirm scope and build the first version on a copy. Week 2: finish, test with real data, fix what we find. Week 3: launch, hand over, two weeks of support.</p>
<h2>Deliverables</h2><ul><li>${esc(g.gigTitle)}, production-ready</li><li>Testing on real data before launch</li><li>Short handover video and written notes</li></ul>
<h2>Timeline</h2><p>Three weeks from kick-off. The launch date is agreed in week 1.</p>
<h2>Investment</h2><p>${investment}. Paid in two parts: half at start, half at launch.</p>
<h2>Next step</h2><p>Shall we book a 20-minute call this week? I will bring two similar projects to look at together.</p>
</body></html>`;
}

export async function generateDemoProposal(gigId: string) {
  const gig = await db.select().from(gigs).where(eq(gigs.id, gigId)).get();
  if (!gig) throw new Error("Gig not found.");

  const html = demoProposalHtml(gig);
  const pdf = await renderPdf(html);
  const dir = pitchDir(gig.id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "proposal.html"), html);
  await writeFile(path.join(dir, "proposal.pdf"), pdf);

  const grade = demoGrade(gig.id, gig.fitScore);
  const now = new Date();
  const pitchVariant = `${companySlug(gig.client)}-${now.toISOString().slice(0, 10)}`;
  await db
    .update(gigs)
    .set({
      pitchVariant,
      proposalPdfPath: `${process.env.PITCH_DIR || "pitches"}/${gig.id}/proposal.pdf`,
      isProposalReady: true,
      proposalGrade: grade,
      proposalGradedAt: now,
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
      title: `Proposal generated — graded ${grade.overall}/100`,
      body: null,
      occurredAt: now,
      source: "system",
    })
    .run();

  return { grade, pitchVariant, files: ["proposal.pdf", "proposal.html"] };
}
