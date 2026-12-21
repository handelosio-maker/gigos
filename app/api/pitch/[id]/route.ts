import { NextResponse } from "next/server";
import { generateProposalToTarget } from "@/lib/pitch/refine";

/**
 * POST /api/pitch/[id] — generate a tailored client proposal (GIGOS-001 §5),
 * running the generate→grade→refine loop to the target win score (default 80)
 * and keeping the best round. Below-target proposals are graded but NOT
 * marked ready (THE BAR). Mac-only: needs the Claude CLI, the base profile
 * file, and local pitches/ storage — same condition SYNC_DISABLED encodes.
 */
interface PitchBody {
  target?: number;
  maxRounds?: number;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (process.env.SYNC_DISABLED === "1") {
    return NextResponse.json(
      { ok: false, error: "Generate proposals from the Mac — this deployment has no Claude CLI or local files." },
      { status: 501 },
    );
  }
  const { id } = await params;
  // Tolerant body parse — the detail-card Regenerate button POSTs no body.
  let body: PitchBody = {};
  try {
    body = ((await req.json()) as PitchBody | null) ?? {};
  } catch {
    body = {};
  }
  const target = body.target ?? 80;
  const maxRounds = body.maxRounds ?? 2;
  try {
    // Demo mode (npm run demo): the same instant template Studio uses, so the
    // card's Regenerate button never reaches for the Claude CLI on stage.
    if (process.env.PITCH_DEMO === "1") {
      const { generateDemoProposal } = await import("@/lib/pitch/demo");
      const demo = await generateDemoProposal(id);
      return NextResponse.json({
        ok: true,
        target,
        rounds: [{ overall: demo.grade.overall, verdict: demo.grade.verdict }],
        keptRound: 1,
        reachedTarget: demo.grade.overall >= target,
        grade: demo.grade,
        pitchVariant: demo.pitchVariant,
        files: demo.files,
      });
    }
    const result = await generateProposalToTarget(id, { target, maxRounds });
    return NextResponse.json({
      ok: true,
      target,
      rounds: result.rounds,
      keptRound: result.keptRound,
      reachedTarget: result.reachedTarget,
      grade: result.final.grade,
      pitchVariant: result.final.pitchVariant,
      proposalPages: result.final.proposalPages,
      warnings: result.final.warnings,
      files: result.final.files,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "proposal generation failed";
    const status = message.includes("not found")
      ? 404
      : message.startsWith("No brief")
        ? 422
        : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
