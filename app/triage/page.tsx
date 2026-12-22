import { count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { scoutGigs } from "@/lib/db/schema";
import { getAllApplications, getScoutJobs } from "@/lib/queries";
import { analyzeRejections, highRejectRoleBuckets } from "@/lib/analysis/rejections";
import { gigBucketsFor } from "@/lib/buckets";
import { readProfileSafe } from "@/lib/profile";
import { buildAffinityProfile } from "@/lib/reco/profile";
import { scoreScoutJob, type Recommendation } from "@/lib/reco/score";
import { JobBoard } from "@/components/job-board";
import { MarketCard, type LaneCard, type LaneGate } from "@/components/market-card";
import { refreshLicenseIfStale, resolvePlanOffline } from "@/lib/license";
import { lanesAllowed } from "@/lib/plan";
import { GATE_LINE, proLive, unlockUrl } from "@/lib/pro";

type Tab = "new" | "dismissed" | "promoted";

/** Ranking kicks in once the pipeline is big enough to mean something. */
const MIN_PROFILE_SAMPLE = 3;

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab: rawTab } = await searchParams;
  const tab: Tab = rawTab === "dismissed" || rawTab === "promoted" ? rawTab : "new";
  const { profile } = readProfileSafe();
  const laneCards: LaneCard[] = profile.lanes.map((l) => {
    const rates = (l.market?.top ?? []).map((p) => p.rate).filter((r): r is number => r != null);
    return {
      id: l.id,
      label: l.label,
      trends: l.trends,
      rateRange: rates.length ? { min: Math.min(...rates), max: Math.max(...rates) } : null,
      fetchedAt: l.market?.fetchedAt ?? null,
    };
  });
  // The gate is up only once the Pro switch is on and this machine is on the free plan.
  // Cache only for this render; a stale cache is re-checked in the background for the next one.
  void refreshLicenseIfStale();
  const { plan } = resolvePlanOffline();
  const gate: LaneGate | null =
    proLive() && plan.tier === "free"
      ? { line: GATE_LINE, unlockUrl: unlockUrl(), allowed: lanesAllowed(plan, profile.lanes.length), perLane: plan.perLane }
      : null;

  const [jobs, counts] = await Promise.all([
    getScoutJobs(tab),
    (async () =>
      Object.fromEntries(
        await Promise.all(
          (["new", "dismissed", "promoted"] as Tab[]).map(async (s): Promise<[Tab, number]> => [
            s,
            (await db.select({ n: count() }).from(scoutGigs).where(eq(scoutGigs.status, s)).get())?.n ?? 0,
          ]),
        ),
      ) as Record<Tab, number>)(),
  ]);

  // JOBDASH-006 §5 — "More like your pipeline": rank Open roles by similarity
  // to the active pipeline; §4's high-reject buckets sink to the bottom.
  let reco: Record<string, Recommendation> | undefined;
  if (tab === "new" && jobs.length > 0) {
    const apps = await getAllApplications();
    const buckets = gigBucketsFor(profile);
    const affinity = buildAffinityProfile(apps, buckets);
    if (affinity.sampleSize >= MIN_PROFILE_SAMPLE) {
      const excluded = highRejectRoleBuckets(analyzeRejections(apps, buckets));
      const scoring = { weights: profile.fit.weights, buckets };
      reco = Object.fromEntries(jobs.map((j) => [j.id, scoreScoutJob(j, affinity, excluded, scoring)]));
      jobs.sort((a, b) => {
        const ra = reco![a.id];
        const rb = reco![b.id];
        if (ra.excluded !== rb.excluded) return ra.excluded ? 1 : -1;
        return rb.score - ra.score || (b.score ?? 0) - (a.score ?? 0);
      });
    }
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Discover</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          Find your next gig
        </h1>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          {reco
            ? "Open gigs ranked by how closely they match your live pipeline — open one, read why, bid in a click."
            : "Gigs your scout surfaced, ranked by fit. Open one, read why it matches, and bid in a click."}
        </p>
      </header>

      <MarketCard lanes={laneCards} gate={gate} />

      <JobBoard jobs={jobs} tab={tab} counts={counts} reco={reco} />

      {gate && (
        <p data-gate className="mt-4 text-center text-[12.5px] text-ink-3">
          {gate.line}{" "}
          <a data-unlock href={gate.unlockUrl} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
            Unlock
          </a>
        </p>
      )}
    </div>
  );
}
