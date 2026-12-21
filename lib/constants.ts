/**
 * Gigos domain vocabulary — GIGOS-001 §3b.
 * Hex values mirror the CSS custom properties in app/globals.css (the reserved
 * status palette). Keep the two in sync; this file is the source of truth for JS
 * (charts, board dots, chips) and CSS is the source of truth for utility classes.
 *
 * Pipeline: sourced → to_bid → proposal_sent → in_discussion → won →
 * in_progress → delivered → paid. Closed tray: lost | withdrawn | ghosted.
 * delivered/paid are terminal success ("done").
 */

import { DEFAULT_CUTOFFS, type FitCutoffs } from "./fit";

export type Status =
  | "sourced"
  | "to_bid"
  | "proposal_sent"
  | "in_discussion"
  | "won"
  | "in_progress"
  | "delivered"
  | "paid"
  | "lost"
  | "withdrawn"
  | "ghosted";

export type FitBand = "strong" | "stretch" | "skip";
export type BudgetFit = "below" | "in_range" | "above" | "unknown";
export type RateType = "fixed" | "hourly" | "milestone";
export type Engagement = "one_off" | "retainer" | "part_time" | "contract";
export type Scope = "micro" | "small" | "medium" | "large";

export interface StatusMeta {
  key: Status;
  label: string;
  color: string;
  /** board = live kanban column · done = terminal success · closed = the collapsed tray */
  group: "triage" | "board" | "done" | "closed";
}

export const STATUS_META: Record<Status, StatusMeta> = {
  sourced: { key: "sourced", label: "Sourced", color: "#6B7686", group: "triage" },
  to_bid: { key: "to_bid", label: "To bid", color: "#B8962A", group: "board" },
  proposal_sent: { key: "proposal_sent", label: "Proposal sent", color: "#4A5565", group: "board" },
  in_discussion: { key: "in_discussion", label: "In discussion", color: "#B8962A", group: "board" },
  won: { key: "won", label: "Won", color: "#2E9E6A", group: "board" },
  in_progress: { key: "in_progress", label: "In progress", color: "#3A5BD9", group: "board" },
  delivered: { key: "delivered", label: "Delivered", color: "#D4AF37", group: "done" },
  paid: { key: "paid", label: "Paid", color: "#2E9E6A", group: "done" },
  lost: { key: "lost", label: "Lost", color: "#C2410C", group: "closed" },
  withdrawn: { key: "withdrawn", label: "Withdrawn", color: "#5b616b", group: "closed" },
  ghosted: { key: "ghosted", label: "Ghosted", color: "#C2410C", group: "closed" },
};

/** The five live board columns, left → right (§3b). */
export const BOARD_COLUMNS: Status[] = [
  "to_bid",
  "proposal_sent",
  "in_discussion",
  "won",
  "in_progress",
];

export const CLOSED_STATUSES: Status[] = ["lost", "withdrawn", "ghosted"];

/** Terminal success — off the live board, counted as wins + earnings. */
export const DONE_STATUSES: Status[] = ["delivered", "paid"];

/** Still-moving pipeline (the "Active gigs" tile). */
export const ACTIVE_STATUSES: Status[] = [
  "to_bid",
  "proposal_sent",
  "in_discussion",
  "won",
  "in_progress",
];

/** Statuses that represent a really-sent proposal (denominator for every rate). */
export const SENT_FUNNEL: Status[] = [
  "proposal_sent",
  "in_discussion",
  "won",
  "in_progress",
  "delivered",
  "paid",
];

/** Won-or-beyond — the win-rate numerator and the earnings base. */
export const WON_STATUSES: Status[] = ["won", "in_progress", "delivered", "paid"];

export function statusMeta(status: string): StatusMeta {
  return STATUS_META[status as Status] ?? STATUS_META.proposal_sent;
}

export interface PlatformMeta {
  key: string;
  label: string;
}

/** Where a gig came from — freelance channels (§3a). */
export const PLATFORMS: PlatformMeta[] = [
  { key: "upwork", label: "Upwork" },
  { key: "contra", label: "Contra" },
  { key: "fiverr", label: "Fiverr" },
  { key: "freelancer", label: "Freelancer" },
  { key: "toptal", label: "Toptal" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "cold-outreach", label: "Cold outreach" },
  { key: "referral", label: "Referral" },
  { key: "repeat-client", label: "Repeat client" },
  { key: "scraper", label: "Gigos scout" },
];

export function platformLabel(key: string | null | undefined): string {
  if (!key) return "—";
  return PLATFORMS.find((s) => s.key === key)?.label ?? key;
}

/**
 * Budget fit of the gig against your target rate (§3a). `tone` groups the
 * chips + the board's "In budget" filter — keep tones in sync with job-board.
 */
export const BUDGET_FIT_META: Record<BudgetFit, { label: string; color: string; tone: string }> = {
  in_range: { label: "In range", color: "#2E9E6A", tone: "In range" },
  above: { label: "Above range", color: "#D4AF37", tone: "In range" },
  below: { label: "Below range", color: "#C2410C", tone: "Below range" },
  unknown: { label: "Budget unclear", color: "#666b7d", tone: "Unknown" },
};

export const BUDGET_FITS: BudgetFit[] = ["below", "in_range", "above", "unknown"];

export const RATE_TYPES: RateType[] = ["fixed", "hourly", "milestone"];
export const RATE_TYPE_META: Record<RateType, { label: string }> = {
  fixed: { label: "Fixed price" },
  hourly: { label: "Hourly" },
  milestone: { label: "Milestones" },
};

export const ENGAGEMENTS: Engagement[] = ["one_off", "retainer", "part_time", "contract"];
export const ENGAGEMENT_META: Record<Engagement, { label: string }> = {
  one_off: { label: "One-off" },
  retainer: { label: "Retainer" },
  part_time: { label: "Part-time" },
  contract: { label: "Contract" },
};

export const SCOPES: Scope[] = ["micro", "small", "medium", "large"];
export const SCOPE_META: Record<Scope, { label: string }> = {
  micro: { label: "Micro" },
  small: { label: "Small" },
  medium: { label: "Medium" },
  large: { label: "Large" },
};

/** §6 deterministic loss & ghost buckets (stored in gigs.closedReason). */
export const LOSS_REASONS = [
  "price",
  "scope_mismatch",
  "timing",
  "chose_other",
  "ghosted",
  "withdrawn",
] as const;
export type LossReason = (typeof LOSS_REASONS)[number];
export const LOSS_REASON_META: Record<LossReason, { label: string }> = {
  price: { label: "Price" },
  scope_mismatch: { label: "Scope mismatch" },
  timing: { label: "Timing" },
  chose_other: { label: "Chose someone else" },
  ghosted: { label: "Ghosted" },
  withdrawn: { label: "Withdrawn" },
};

/** Derive band from score — >= strong cut-off / >= stretch cut-off / else skip (defaults 75 / 50). */
export function deriveFitBand(
  score: number | null | undefined,
  cutoffs: FitCutoffs = DEFAULT_CUTOFFS,
): FitBand | null {
  if (score == null) return null;
  if (score >= cutoffs.strong) return "strong";
  if (score >= cutoffs.stretch) return "stretch";
  return "skip";
}

export const FIT_BAND_META: Record<FitBand, { label: string; color: string }> = {
  strong: { label: "Strong fit", color: "#2E9E6A" },
  stretch: { label: "Stretch", color: "#B8962A" },
  skip: { label: "Skip", color: "#4A5565" },
};

export function fitBandFor(
  band: string | null | undefined,
  score: number | null | undefined,
  cutoffs: FitCutoffs = DEFAULT_CUTOFFS,
): FitBand | null {
  if (band === "strong" || band === "stretch" || band === "skip") return band;
  return deriveFitBand(score, cutoffs);
}

/**
 * Gig-type buckets for the "where do I actually win work" analysis. Order
 * matters: specialised buckets match before the broad ones.
 */
export const GIG_BUCKETS: { key: string; label: string; match: RegExp }[] = [
  { key: "web", label: "Web / app build", match: /website|web ?app|shopify|webflow|next\.?js|react|frontend|full[- ]?stack/i },
  { key: "design", label: "Design / brand", match: /design|brand|logo|ui\b|ux\b|figma|identity/i },
  { key: "content", label: "Content / SEO", match: /content|copywrit|seo\b|blog|newsletter|article/i },
  { key: "automation", label: "Automation / AI", match: /automat|\bai\b|agent|integration|zapier|make\b|workflow|llm/i },
  { key: "consult", label: "Consulting / audit", match: /consult|audit|strategy|advisor|coaching/i },
];

export function gigBucket(title: string): { key: string; label: string } {
  for (const b of GIG_BUCKETS) if (b.match.test(title)) return { key: b.key, label: b.label };
  return { key: "other", label: "Other" };
}

/** Weekly proposal-volume goal (velocity goal line). */
export const WEEKLY_GOAL = 5;

/** A client follow-up is "overdue" after this many silent days. */
export const FOLLOWUP_SILENT_DAYS = 7;

/** Categorical chart ramp (identity) — mirrors --chart-1..5. Validator-passed (dark, both surfaces). */
export const CHART_CATEGORICAL = ["#B8962A", "#2E9E6A", "#B8962A", "#C2410C", "#3A5BD9"];

/* ==========================================================================
   The freelance marketplaces / boards the gig-scraper should trawl. The
   scraper repo reads these; importScoutGigs() then pulls whatever it wrote.
   Scheduled scraping is deliberately out of scope.
   ========================================================================== */

export const SEARCH_SOURCES: { key: string; label: string; url: string; lane: "global-remote" | "berlin-local" }[] = [
  { key: "upwork", label: "Upwork", url: "https://www.upwork.com/nx/search/jobs", lane: "global-remote" },
  { key: "contra", label: "Contra", url: "https://contra.com/opportunities", lane: "global-remote" },
  { key: "fiverr", label: "Fiverr (briefs)", url: "https://www.fiverr.com/briefs", lane: "global-remote" },
  { key: "freelancer", label: "Freelancer", url: "https://www.freelancer.com/jobs", lane: "global-remote" },
  { key: "toptal", label: "Toptal", url: "https://www.toptal.com/freelance-jobs", lane: "global-remote" },
  { key: "wellfound-contract", label: "Wellfound (contract)", url: "https://wellfound.com/role/r/contractor", lane: "global-remote" },
  { key: "linkedin", label: "LinkedIn (contract)", url: "https://www.linkedin.com/jobs", lane: "global-remote" },
  { key: "yc-contract", label: "YC startups (contract)", url: "https://www.workatastartup.com/jobs", lane: "global-remote" },
  { key: "solidgigs", label: "SolidGigs", url: "https://solidgigs.com", lane: "global-remote" },
  { key: "peopleperhour", label: "PeoplePerHour", url: "https://www.peopleperhour.com", lane: "global-remote" },
  { key: "berlin-direct", label: "Berlin studios (direct)", url: "https://berlinstartupjobs.com", lane: "berlin-local" },
  { key: "twitter-hire", label: "X / Twitter #hiring", url: "https://twitter.com/search", lane: "global-remote" },
];

/** Target gig briefs — the lanes the freelancer sells into (see gigos.profile.json). */
export const SEARCH_QUERIES: string[] = [
  "Next.js developer",
  "Shopify build",
  "Webflow to Next.js",
  "landing page design",
  "AI automation consultant",
  "workflow automation",
  "agent / LLM integration",
  "full-stack contractor",
  "product design freelance",
  "MVP build",
  "SaaS dashboard build",
  "technical audit",
];

/**
 * Tiered scoring prompt for the scraper's LLM pass. Gates first, rubric second;
 * output = one JSON object per gig matching the scoutGigs shape importScoutGigs()
 * expects (platform/title/client/url/score/reason/budget).
 */
export const SCOUT_SCORING_PROMPT = `You score one freelance gig / project brief for the freelancer described in gigos.profile.json (name, headline, skills with weights, offLane, budgetFloor). Their lane is the headline and skills; their floor is budgetFloor. They prefer remote, async, scoped project work and avoid spec work, contests, and race-to-the-bottom bidding.

HARD GATES — evaluate in order; any failure caps score at 25 and the reason must name the failed gate:
G1 REAL BUDGET: brief has a real budget or is clearly a paid engagement (not "build my startup for equity", not a contest / spec work). Sub-$300 quick gigs fail.
G2 IN SKILL LANE: the brief matches the headline and skills in the profile. Anything listed in offLane, or an unrelated trade, fails.
G3 REACHABLE: remote-friendly or async; a live client who can actually decide (not a vague "maybe later").

RUBRIC (gates passed → score 40..100):
+ core lane (top-weighted skills), clear scope, budget at or above the floor: 85–100
+ good-fit lane work with some scope ambiguity: 70–90
+ adjacent (small site, tweaks, audit) with fair budget: 55–80
− vague scope, weak budget, or heavy-competition marketplace churn: score ≤ 30

OUTPUT — exactly one JSON object, no prose:
{"platform":"<board key>","title":"<gig title>","client":"<client / poster>","url":"<canonical brief url>","score":<0-100 integer>,"reason":"<one sentence: strongest fit signal or the failed gate>","budget":"below|in_range|above|unknown"}`;
