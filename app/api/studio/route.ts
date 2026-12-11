import { NextResponse } from "next/server";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { gigs, scoutGigs } from "@/lib/db/schema";
import { createApplication } from "@/lib/actions";
import { resolveBrief } from "@/lib/pitch/generate";
import { generateProposalToTarget } from "@/lib/pitch/refine";

/**
 * POST /api/studio — Proposal Studio (GIGOS-001 §5).
 * Input: a Discover gig OR a pasted client brief. Creates (or reuses) the gig
 * card, then runs the generate→grade→refine loop to the target win score.
 * Mac-only (Claude CLI + local files).
 */

interface StudioBody {
  scoutGigId?: string;
  manual?: {
    client?: string;
    gigTitle?: string;
    brief?: string;
    proposalUrl?: string;
  };
  target?: number;
  maxRounds?: number;
}

export async function POST(req: Request) {
  if (process.env.SYNC_DISABLED === "1") {
    return NextResponse.json(
      { ok: false, error: "Proposal Studio runs on the Mac — this deployment has no Claude CLI." },
      { status: 501 },
    );
  }

  let body: StudioBody;
  try {
    body = (await req.json()) as StudioBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    let gigId: string;

    if (body.scoutGigId) {
      const gig = await db
        .select()
        .from(scoutGigs)
        .where(eq(scoutGigs.id, body.scoutGigId))
        .get();
      if (!gig) return NextResponse.json({ ok: false, error: "Scout gig not found." }, { status: 404 });
      if (gig.status === "promoted" && gig.promotedGigId) {
        gigId = gig.promotedGigId; // already on the board — reuse the card
      } else {
        // fail BEFORE creating a card if the posting URL yields no brief text
        if (process.env.PITCH_DEMO !== "1")
          await resolveBrief({ briefUrl: null, proposalUrl: gig.url, notes: null });
        const created = await createApplication({
          client: gig.client ?? "Unknown",
          gigTitle: gig.title ?? "Untitled gig",
          platform: gig.platform ?? "scraper",
          fitScore: gig.score ?? null,
          budgetFit: gig.budgetFlag ?? "unknown",
          isProposalReady: false,
          proposalUrl: gig.url ?? "",
          status: "to_bid",
          scoutGigId: gig.id,
        });
        gigId = created.id;
      }
    } else if (body.manual) {
      const { client, gigTitle, brief, proposalUrl } = body.manual;
      if (!client?.trim() || !gigTitle?.trim() || !brief?.trim()) {
        return NextResponse.json(
          { ok: false, error: "Client, gig title, and brief text are required for a pasted brief." },
          { status: 422 },
        );
      }
      // Idempotent re-runs: reuse an existing open card for the same client+role
      // (e.g. after a timed-out attempt) instead of duplicating it.
      const existing = await db
        .select({ id: gigs.id })
        .from(gigs)
        .where(
          and(
            sql`lower(${gigs.client}) = lower(${client.trim()})`,
            sql`lower(${gigs.gigTitle}) = lower(${gigTitle.trim()})`,
            notInArray(gigs.status, ["lost", "withdrawn", "ghosted"]),
          ),
        )
        .get();
      if (existing) {
        gigId = existing.id;
      } else {
        // Pasted brief goes into notes — resolveBrief() falls back to notes when no URL resolves.
        const created = await createApplication({
          client,
          gigTitle,
          platform: "cold-outreach",
          fitScore: null,
          budgetFit: "unknown",
          isProposalReady: false,
          proposalUrl: proposalUrl || "",
          status: "to_bid",
          notes: brief,
        });
        gigId = created.id;
      }
    } else {
      return NextResponse.json(
        { ok: false, error: "Pick a scouted gig or paste a brief." },
        { status: 422 },
      );
    }

    // Demo mode (npm run demo): instant templated proposal — Studio never stalls on stage.
    if (process.env.PITCH_DEMO === "1") {
      const { generateDemoProposal } = await import("@/lib/pitch/demo");
      const demo = await generateDemoProposal(gigId);
      return NextResponse.json({
        ok: true,
        gigId,
        rounds: [{ overall: demo.grade.overall, verdict: demo.grade.verdict }],
        keptRound: 1,
        reachedTarget: demo.grade.overall >= (body.target ?? 80),
        grade: demo.grade,
        pitchVariant: demo.pitchVariant,
        files: demo.files,
      });
    }

    const result = await generateProposalToTarget(gigId, {
      target: body.target,
      maxRounds: body.maxRounds,
    });

    return NextResponse.json({
      ok: true,
      gigId,
      rounds: result.rounds,
      keptRound: result.keptRound,
      reachedTarget: result.reachedTarget,
      grade: result.final.grade,
      pitchVariant: result.final.pitchVariant,
      files: result.final.files,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "studio run failed";
    const status = message.startsWith("No brief") ? 422 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
