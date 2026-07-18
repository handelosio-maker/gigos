import { NextResponse } from "next/server";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { gigs, scoutGigs } from "@/lib/db/schema";
import { createApplication } from "@/lib/actions";
import { resolveJd } from "@/lib/kit/generate";
import { generateKitToTarget } from "@/lib/kit/refine";

/**
 * POST /api/studio — Kit Studio (JOBDASH-005 v1.2).
 * Input: a Scout Inbox job OR a pasted JD. Creates (or reuses) the
 * application card, then runs the generate→grade→refine loop to the target
 * relatability score. Mac-only (Claude CLI + local files).
 */

interface StudioBody {
  scoutGigId?: string;
  manual?: {
    client?: string;
    gigTitle?: string;
    jd?: string;
    proposalUrl?: string;
  };
  target?: number;
  maxRounds?: number;
}

export async function POST(req: Request) {
  if (process.env.SYNC_DISABLED === "1") {
    return NextResponse.json(
      { ok: false, error: "Kit Studio runs on the Mac — this deployment has no Claude CLI." },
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
      const job = await db
        .select()
        .from(scoutGigs)
        .where(eq(scoutGigs.id, body.scoutGigId))
        .get();
      if (!job) return NextResponse.json({ ok: false, error: "Scout job not found." }, { status: 404 });
      if (job.status === "promoted" && job.promotedGigId) {
        gigId = job.promotedGigId; // already on the board — reuse the card
      } else {
        // fail BEFORE creating a card if the posting URL yields no JD text
        await resolveJd({ briefUrl: null, proposalUrl: job.url, notes: null });
        const created = await createApplication({
          client: job.client ?? "Unknown",
          gigTitle: job.title ?? "Unknown role",
          platform: "scraper",
          fitScore: job.score ?? null,
          budgetFit: "unknown",
          isProposalReady: false,
          proposalUrl: job.url ?? "",
          status: "to_bid",
          scoutGigId: job.id,
        });
        gigId = created.id;
      }
    } else if (body.manual) {
      const { client, gigTitle, jd, proposalUrl } = body.manual;
      if (!client?.trim() || !gigTitle?.trim() || !jd?.trim()) {
        return NextResponse.json(
          { ok: false, error: "Company, role, and JD text are required for a pasted job." },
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
        // Pasted JD goes into notes — resolveJd() falls back to notes when no URL resolves.
        const created = await createApplication({
          client,
          gigTitle,
          platform: "cold-email",
          fitScore: null,
          budgetFit: "unknown",
          isProposalReady: false,
          proposalUrl: proposalUrl || "",
          status: "to_bid",
          notes: jd,
        });
        gigId = created.id;
      }
    } else {
      return NextResponse.json(
        { ok: false, error: "Pick a scout job or paste a JD." },
        { status: 422 },
      );
    }

    const result = await generateKitToTarget(gigId, {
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
    const status = message.startsWith("No job description") ? 422 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
