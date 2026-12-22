import { bucketOf, OTHER_BUCKET, type GigBucket } from "@/lib/buckets";
import { ENGAGEMENT_RE, type FitWeights } from "@/lib/fit";
import { titleTokens, type AffinityProfile } from "./profile";

/**
 * Similarity of one scout gig to the active pipeline, 0..100. Pure and
 * per-row (ONE reusable fn looped over all rows). Gig-type buckets flagged as
 * high-loss come in via `excludeBuckets` and mark the recommendation
 * excluded — the feedback loop closes here.
 *
 * The weights are the user's fit settings (`profile.fit.weights`): skills
 * (lane share + shared keywords) · budget · platform · engagement. Bids are
 * not known here, so `competition` is left out of the denominator. The
 * prior-fit term (the scout score feeding back) stays an internal 15 points.
 */

export interface ScoutJobLike {
  title: string | null;
  budgetFlag: string | null;
  platform: string | null;
  score: number | null;
}

export interface Recommendation {
  /** similarity 0..100 */
  score: number;
  /** one-line "why recommended" (or why paused) for the detail pane */
  why: string;
  excluded: boolean;
}

export interface ScoreOptions {
  weights: FitWeights;
  buckets: GigBucket[];
}

/** Prior-fit term: the scout score feeding back. Not a user preference. */
export const FIT_POINTS = 15;

/** Budget-fit gate as a fraction of the budget weight — below-rate briefs earn almost nothing. */
const BUDGET_FRACTION: Record<string, number> = {
  in_range: 1,
  above: 1,
  unknown: 0.5,
  below: 0.15,
  // legacy scraper flags (pre-Gigos vocabulary) — mapped, not dropped
  none: 1,
  bonus: 0.9,
  de_en: 0.3,
  native: 0,
};

/** Channel reputation out of 10 — referrals and vetted marketplaces rank ahead of churn. */
const PLATFORM_POINTS: Record<string, number> = {
  referral: 10,
  "repeat-client": 10,
  toptal: 9,
  contra: 8,
  upwork: 7,
  "yc-contract": 7,
  linkedin: 6,
  "wellfound-contract": 6,
  "berlin-direct": 6,
  "cold-outreach": 5,
  scraper: 5,
  freelancer: 4,
  peopleperhour: 4,
  solidgigs: 4,
  "twitter-hire": 4,
  fiverr: 3,
};

export function scoreScoutJob(
  job: ScoutJobLike,
  profile: AffinityProfile,
  excludeBuckets: string[],
  opts: ScoreOptions,
): Recommendation {
  const w = opts.weights;
  const bucket = bucketOf(job.title ?? "", opts.buckets);
  const maxWeight = profile.buckets[0]?.weight ?? 0;
  const bucketWeight = profile.buckets.find((b) => b.key === bucket.key)?.weight ?? 0;
  const share = maxWeight > 0 ? bucketWeight / maxWeight : 0;
  const bucketPts = w.skills * 0.7 * share;

  const tokens = new Set(titleTokens(job.title));
  const matched = profile.keywords.filter((k) => tokens.has(k));
  const keywordPts = w.skills * 0.3 * (Math.min(matched.length, 3) / 3);

  const budgetPts = w.budget * (BUDGET_FRACTION[job.budgetFlag ?? "unknown"] ?? BUDGET_FRACTION.unknown);
  const platformPts = job.platform ? w.platform * ((PLATFORM_POINTS[job.platform] ?? 5) / 10) : 0;
  const engagementPts = ENGAGEMENT_RE.test(job.title ?? "") ? w.engagement : 0;

  const fitBase = job.score ?? profile.medianFit ?? 50;
  const clampedFit = Math.max(0, Math.min(100, fitBase));
  const fitPts = FIT_POINTS * (clampedFit / 100);

  const denominator = w.skills + w.budget + w.platform + w.engagement + FIT_POINTS;
  const score = Math.round(
    (100 * (bucketPts + keywordPts + budgetPts + platformPts + engagementPts + fitPts)) / denominator,
  );

  if (excludeBuckets.includes(bucket.key)) {
    return {
      score,
      excluded: true,
      why: `Paused — your ${bucket.label} gigs keep ending in a loss, so this lane is ranked last.`,
    };
  }

  const parts: string[] = [];
  // "Other" is the catch-all, not one of the user's lanes — never name it as one.
  if (w.skills > 0 && bucket.key !== OTHER_BUCKET.key && bucketPts >= w.skills * 0.35) parts.push(`your ${bucket.label} lane`);
  if (matched.length > 0)
    parts.push(`shares ${matched.slice(0, 2).map((k) => `“${k}”`).join(", ")}`);
  if (w.budget > 0 && budgetPts >= w.budget) parts.push("in budget");
  if (w.platform > 0 && platformPts >= w.platform * 0.8) parts.push("strong channel");
  if (engagementPts > 0) parts.push("ongoing work");
  // Display the clamped value — a scraper glitch (score 150) must not render.
  if (job.score != null && clampedFit >= 75) parts.push(`fit ${clampedFit}`);

  return {
    score,
    excluded: false,
    why: parts.length
      ? `Matches ${parts.join(" · ")}`
      : "Low overlap with your current pipeline.",
  };
}
