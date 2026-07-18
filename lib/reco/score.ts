import { gigBucket } from "@/lib/constants";
import { titleTokens, type AffinityProfile } from "./profile";

/**
 * Similarity of one scout gig to the active pipeline, 0..100. Pure and
 * per-row (ONE reusable fn looped over all rows). Gig-type buckets flagged as
 * high-loss come in via `excludeBuckets` and mark the recommendation
 * excluded — the feedback loop closes here.
 *
 * GIGOS-001 §5 weighting: skill match (lane + keywords) · budget fit ·
 * engagement type · platform reputation · scraper fit score.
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

export const RECO_WEIGHTS = {
  bucket: 35,
  keywords: 15,
  budget: 20,
  platform: 10,
  engagement: 5,
  fit: 15,
} as const;

/** Budget-fit gate as points — below-rate briefs earn almost nothing here. */
const BUDGET_POINTS: Record<string, number> = {
  in_range: 20,
  above: 20,
  unknown: 10,
  below: 3,
  // legacy scraper flags (pre-Gigos vocabulary) — mapped, not dropped
  none: 20,
  bonus: 18,
  de_en: 6,
  native: 0,
};

/** Channel reputation — referrals and vetted marketplaces rank ahead of churn. */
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

/** Ongoing/retainer engagements beat one-shot churn when the title says so. */
const ENGAGEMENT_RE = /retainer|ongoing|long[- ]term|monthly|part[- ]time|embedded/i;

export function scoreScoutJob(
  job: ScoutJobLike,
  profile: AffinityProfile,
  excludeBuckets: string[] = [],
): Recommendation {
  const bucket = gigBucket(job.title ?? "");
  const maxWeight = profile.buckets[0]?.weight ?? 0;
  const bucketWeight = profile.buckets.find((b) => b.key === bucket.key)?.weight ?? 0;
  const bucketPts =
    maxWeight > 0 ? RECO_WEIGHTS.bucket * (bucketWeight / maxWeight) : 0;

  const tokens = new Set(titleTokens(job.title));
  const matched = profile.keywords.filter((k) => tokens.has(k));
  const keywordPts = RECO_WEIGHTS.keywords * (Math.min(matched.length, 3) / 3);

  const budgetPts = BUDGET_POINTS[job.budgetFlag ?? "unknown"] ?? BUDGET_POINTS.unknown;
  const platformPts = job.platform ? (PLATFORM_POINTS[job.platform] ?? 5) : 0;
  const engagementPts = ENGAGEMENT_RE.test(job.title ?? "") ? RECO_WEIGHTS.engagement : 0;

  const fitBase = job.score ?? profile.medianFit ?? 50;
  const clampedFit = Math.max(0, Math.min(100, fitBase));
  const fitPts = RECO_WEIGHTS.fit * (clampedFit / 100);

  const score = Math.round(
    bucketPts + keywordPts + budgetPts + platformPts + engagementPts + fitPts,
  );

  if (excludeBuckets.includes(bucket.key)) {
    return {
      score,
      excluded: true,
      why: `Paused — your ${bucket.label} gigs keep ending in a loss, so this lane is ranked last.`,
    };
  }

  const parts: string[] = [];
  if (bucketPts >= RECO_WEIGHTS.bucket / 2) parts.push(`your ${bucket.label} lane`);
  if (matched.length > 0)
    parts.push(`shares ${matched.slice(0, 2).map((k) => `“${k}”`).join(", ")}`);
  if (budgetPts >= RECO_WEIGHTS.budget) parts.push("in budget");
  if (platformPts >= 8) parts.push("strong channel");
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
