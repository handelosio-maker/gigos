/**
 * Fit settings and the shared brief scorer.
 *
 * One weight set, set by the user in setup, drives both the live-gig scorer
 * (here, `scoreBrief`) and the Discover re-sort (`lib/reco/score.ts`). Each
 * scorer uses the keys it can measure and normalises by the weights it used,
 * so a score is always 0..100 whatever the weights add up to.
 *
 * Nothing here imports `server-only`, the database or anything from `app/`:
 * `tsx` scripts and route handlers both call it.
 */

export type FitWeightKey = "skills" | "budget" | "competition" | "engagement" | "platform";
export type FitWeights = Record<FitWeightKey, number>;
export interface FitCutoffs {
  strong: number;
  stretch: number;
}
export interface FitSettings {
  weights: FitWeights;
  cutoffs: FitCutoffs;
}

export const FIT_WEIGHT_KEYS: FitWeightKey[] = ["skills", "budget", "competition", "engagement", "platform"];

export const DEFAULT_WEIGHTS: FitWeights = { skills: 50, budget: 25, competition: 10, engagement: 5, platform: 10 };
export const DEFAULT_CUTOFFS: FitCutoffs = { strong: 75, stretch: 50 };
export const DEFAULT_FIT: FitSettings = { weights: DEFAULT_WEIGHTS, cutoffs: DEFAULT_CUTOFFS };

/** What each weight means to the user, in the words both doors show. */
export const FIT_WEIGHT_LABELS: Record<FitWeightKey, string> = {
  skills: "skills match",
  budget: "budget at or above your floor",
  competition: "few bids so far",
  engagement: "ongoing work",
  platform: "channel reputation",
};

/** Ongoing/retainer engagements beat one-shot churn when the title says so. */
export const ENGAGEMENT_RE = /retainer|ongoing|long[- ]term|monthly|part[- ]time|embedded/i;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Shape-checks fit settings; throws an Error the user can act on. */
export function validateFit(input: unknown): FitSettings {
  if (!isRecord(input) || !isRecord(input.weights) || !isRecord(input.cutoffs)) {
    throw new Error("Fit settings need weights and cutoffs");
  }
  const weights = {} as FitWeights;
  for (const key of FIT_WEIGHT_KEYS) {
    const v = input.weights[key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
      throw new Error("Weights must be whole numbers of 0 or more");
    }
    weights[key] = v;
  }
  if (FIT_WEIGHT_KEYS.every((k) => weights[k] === 0)) {
    throw new Error("At least one weight must be above 0");
  }
  const { strong, stretch } = input.cutoffs;
  for (const v of [strong, stretch]) {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 1 || v > 100) {
      throw new Error("Cut-offs must be between 1 and 100");
    }
  }
  if ((stretch as number) >= (strong as number)) {
    throw new Error("Stretch must be below Strong");
  }
  return { weights, cutoffs: { strong: strong as number, stretch: stretch as number } };
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * Start-of-word match: `keyword` found in `text` at an index that is 0 or
 * preceded by a non-word character. Nothing is required after the keyword,
 * so `react` matches "reactjs" while `ai` does not match "email". Literal,
 * so `c++` and `node.js` match themselves. Both arguments lowercased by the caller.
 */
export function matchesKeyword(text: string, keyword: string): boolean {
  if (!keyword) return false;
  let from = 0;
  while (from <= text.length) {
    const i = text.indexOf(keyword, from);
    if (i < 0) return false;
    if (i === 0 || !WORD_CHAR.test(text[i - 1])) return true;
    from = i + 1;
  }
  return false;
}

export type BudgetFlag = "in_range" | "below" | "unknown";

export interface Floors {
  hourlyUsd: number;
  fixedUsd: number;
}

/** Where a brief's top budget sits against the user's floors. */
export function budgetFlagFor(rateType: "hourly" | "fixed", usdMax: number, floor: Floors, below: Floors): BudgetFlag {
  if (!Number.isFinite(usdMax) || usdMax <= 0) return "unknown";
  const f = rateType === "hourly" ? floor.hourlyUsd : floor.fixedUsd;
  const b = rateType === "hourly" ? below.hourlyUsd : below.fixedUsd;
  if (usdMax >= f) return "in_range";
  if (usdMax < b) return "below";
  return "unknown";
}

export interface BriefInput {
  title: string;
  text: string;
  budgetFlag: BudgetFlag;
  bids: number | null;
}

export interface BriefScore {
  total: number;
  hits: string[];
  reason: string;
}

const BUDGET_WORDS: Record<BudgetFlag, string> = {
  in_range: "budget in range",
  below: "budget below range",
  unknown: "budget borderline",
};

/** Score one brief 0..100 (clamped 5..97) against the user's skills, off-lane words and weights. */
export function scoreBrief(
  input: BriefInput,
  p: { skills: Record<string, number>; offLane: string[]; weights: FitWeights },
): BriefScore {
  const title = input.title.toLowerCase();
  const text = `${title} ${input.text.toLowerCase()}`;
  const hits = Object.keys(p.skills).filter((k) => matchesKeyword(text, k.toLowerCase()));
  const skillsFrac = Math.min(1, hits.reduce((sum, k) => sum + p.skills[k], 0) / 40);
  const budgetFrac = input.budgetFlag === "in_range" ? 1 : input.budgetFlag === "unknown" ? 0.2 : -0.6;
  const engFrac = ENGAGEMENT_RE.test(input.title) ? 1 : 0;

  const w = p.weights;
  const parts: [number, number][] = [
    [w.skills, skillsFrac],
    [w.budget, budgetFrac],
    [w.engagement, engFrac],
  ];
  if (input.bids != null) {
    const compFrac = input.bids <= 10 ? 1 : input.bids <= 30 ? 0.5 : 0;
    parts.push([w.competition, compFrac]);
  }
  const used = parts.reduce((s, [weight]) => s + weight, 0);
  const sum = parts.reduce((s, [weight, frac]) => s + weight * frac, 0);
  let total = used > 0 ? Math.round((100 * sum) / used) : 0;
  if (p.offLane.some((word) => matchesKeyword(title, word.toLowerCase()))) total -= 35;
  total = Math.max(5, Math.min(97, total));

  const reason = `${hits.slice(0, 4).join(", ") || "no stack match"} · ${BUDGET_WORDS[input.budgetFlag]} · ${input.bids ?? "?"} bids so far`;
  return { total, hits, reason };
}
