/**
 * Gigos domain vocabulary — freelance overlay on the Scout engine.
 * Status KEYS are kept identical to the underlying pipeline engine (so the
 * board, action-queue, email-sync and analytics logic keep working unchanged);
 * only the labels, colors and vocabulary are freelance-facing. Hex values mirror
 * app/globals.css (the reserved status palette) — keep the two in sync.
 *
 * Semantic overlay (engine key → freelance meaning):
 *   sourced=Sourced · to_apply=To bid · applied=Proposal sent ·
 *   screening=In discussion · interview=Shortlisted · offer=Won ·
 *   rejected=Lost · withdrawn=Withdrawn · expired_missed=Ghosted
 */

export type Status =
  | "sourced"
  | "to_apply"
  | "applied"
  | "screening"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn"
  | "expired_missed";

export type FitBand = "strong" | "stretch" | "skip";
/** Budget fit of a gig against your target rate (engine keys retained). */
export type GermanReq = "none" | "bonus" | "de_en" | "native" | "unknown";
export type WorkMode = "remote" | "hybrid" | "onsite";

export interface StatusMeta {
  key: Status;
  label: string;
  color: string;
  /** shown on the board? (closed states live in the collapsed tray) */
  group: "triage" | "board" | "closed";
}

export const STATUS_META: Record<Status, StatusMeta> = {
  sourced: { key: "sourced", label: "Sourced", color: "#8a8fa3", group: "triage" },
  to_apply: { key: "to_apply", label: "To bid", color: "#9b8cff", group: "board" },
  applied: { key: "applied", label: "Proposal sent", color: "#6b7a99", group: "board" },
  screening: { key: "screening", label: "In discussion", color: "#fbb03b", group: "board" },
  interview: { key: "interview", label: "Shortlisted", color: "#17c08a", group: "board" },
  offer: { key: "offer", label: "Won", color: "#f4c430", group: "board" },
  rejected: { key: "rejected", label: "Lost", color: "#fb5473", group: "closed" },
  withdrawn: { key: "withdrawn", label: "Withdrawn", color: "#5b616b", group: "closed" },
  expired_missed: { key: "expired_missed", label: "Ghosted", color: "#ff5a52", group: "closed" },
};

/** The five live board columns, left → right. */
export const BOARD_COLUMNS: Status[] = [
  "to_apply",
  "applied",
  "screening",
  "interview",
  "offer",
];

export const CLOSED_STATUSES: Status[] = ["rejected", "withdrawn", "expired_missed"];

/** Live-pipeline gigs (used for the "Active gigs" tile). */
export const ACTIVE_STATUSES: Status[] = [
  "to_apply",
  "applied",
  "screening",
  "interview",
  "offer",
];

/** Statuses that represent a real submitted proposal (denominator for rates). */
export const APPLIED_FUNNEL: Status[] = [
  "applied",
  "screening",
  "interview",
  "offer",
];

export function statusMeta(status: string): StatusMeta {
  return STATUS_META[status as Status] ?? STATUS_META.applied;
}

export interface SourceMeta {
  key: string;
  label: string;
}

/** Where a gig came from — freelance channels. */
export const SOURCES: SourceMeta[] = [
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

export function sourceLabel(key: string | null | undefined): string {
  if (!key) return "—";
  return SOURCES.find((s) => s.key === key)?.label ?? key;
}

/**
 * Budget fit against your target rate. Engine keys (none/bonus/de_en/native/
 * unknown) are retained so the sync + analytics grouping keeps working; the
 * labels + tones are freelance-facing (In range / Below range / Unknown).
 */
export const GERMAN_REQ_META: Record<GermanReq, { label: string; color: string; tone: string }> = {
  none: { label: "In budget", color: "#17c08a", tone: "In range" },
  bonus: { label: "Flexible budget", color: "#8a8fa3", tone: "In range" },
  de_en: { label: "Tight budget", color: "#fbb03b", tone: "Below range" },
  native: { label: "Below rate", color: "#fb5473", tone: "Below range" },
  unknown: { label: "Budget unclear", color: "#666b7d", tone: "Unknown" },
};

/** §4: derive band from score when null — >=75 strong / >=50 stretch / <50 skip. */
export function deriveFitBand(score: number | null | undefined): FitBand | null {
  if (score == null) return null;
  if (score >= 75) return "strong";
  if (score >= 50) return "stretch";
  return "skip";
}

export const FIT_BAND_META: Record<FitBand, { label: string; color: string }> = {
  strong: { label: "Strong fit", color: "#17c08a" },
  stretch: { label: "Stretch", color: "#fbb03b" },
  skip: { label: "Skip", color: "#6b7a99" },
};

export function fitBandFor(
  band: string | null | undefined,
  score: number | null | undefined,
): FitBand | null {
  if (band === "strong" || band === "stretch" || band === "skip") return band;
  return deriveFitBand(score);
}

export const WORK_MODES: WorkMode[] = ["remote", "hybrid", "onsite"];
export const SENIORITY = ["intern", "early", "mid", "senior"] as const;

/**
 * Gig-type buckets for the "where do I actually win work" analysis. Order
 * matters: specialised buckets match before the broad ones.
 */
export const ROLE_BUCKETS: { key: string; label: string; match: RegExp }[] = [
  { key: "web", label: "Web / app build", match: /website|web ?app|shopify|webflow|next\.?js|react|frontend|full[- ]?stack/i },
  { key: "design", label: "Design / brand", match: /design|brand|logo|ui\b|ux\b|figma|identity/i },
  { key: "content", label: "Content / SEO", match: /content|copywrit|seo\b|blog|newsletter|article/i },
  { key: "automation", label: "Automation / AI", match: /automat|\bai\b|agent|integration|zapier|make\b|workflow|llm/i },
  { key: "consult", label: "Consulting / audit", match: /consult|audit|strategy|advisor|coaching/i },
];

export function roleBucket(title: string): { key: string; label: string } {
  for (const b of ROLE_BUCKETS) if (b.match.test(title)) return { key: b.key, label: b.label };
  return { key: "other", label: "Other" };
}

/** Weekly proposal-volume goal (velocity goal line). */
export const WEEKLY_GOAL = 5;

/** A client follow-up is "overdue" after this many silent days. */
export const FOLLOWUP_SILENT_DAYS = 7;

/** Categorical chart ramp (identity) — mirrors --chart-1..5. Validator-passed (dark, both surfaces). */
export const CHART_CATEGORICAL = ["#7c6bf5", "#0fa39a", "#c98317", "#d4557c", "#5b8def"];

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

/** Target gig briefs — the build/design/automation lanes Pranav sells into. */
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
 * expects (keys unchanged: source/title/company/url/score/reason/language).
 */
export const SCOUT_SCORING_PROMPT = `You score one freelance gig / project brief for Pranav Patil — an independent full-stack + automation builder (Next.js, React, Shopify/Webflow, AI agents & LLM pipelines, ops automation). Target rate ~$60–90/hr or fixed equivalents; prefers remote, async, scoped project work; avoids spec work, contests, and race-to-the-bottom bidding.

HARD GATES — evaluate in order; any failure caps score at 25 and the reason must name the failed gate:
G1 REAL BUDGET: brief has a real budget or is clearly a paid engagement (not "build my startup for equity", not a contest / spec work). Sub-$300 quick gigs fail.
G2 IN SKILL LANE: web/app build, design-to-code, automation/AI integration, or technical consulting. Pure graphic-only, data-entry, or unrelated trades fail.
G3 REACHABLE: remote-friendly or async; a live client who can actually decide (not a vague "maybe later").

RUBRIC (gates passed → score 40..100):
+ core lane, clear scope, healthy budget (Next.js/Shopify build, automation/agent integration, SaaS dashboard): 85–100
+ good-fit build/design-to-code with some scope ambiguity: 70–90
+ adjacent (small site, tweaks, audit) with fair budget: 55–80
− vague scope, weak budget, or heavy-competition marketplace churn: score ≤ 30

OUTPUT — exactly one JSON object, no prose:
{"source":"<board key>","title":"<gig title>","company":"<client / poster>","url":"<canonical brief url>","score":<0-100 integer>,"reason":"<one sentence: strongest fit signal or the failed gate>","language":"none|bonus|de_en|native"}`;
