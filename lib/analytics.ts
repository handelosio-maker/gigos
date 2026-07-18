import "server-only";
import {
  differenceInCalendarDays,
  format,
  startOfISOWeek,
  getISOWeek,
  addWeeks,
  addMonths,
  startOfMonth,
  isBefore,
} from "date-fns";
import { getAllApplications } from "./queries";
import {
  BUDGET_FIT_META,
  RATE_TYPE_META,
  WEEKLY_GOAL,
  WON_STATUSES,
  type BudgetFit,
  type RateType,
  type Status,
} from "./constants";
import type { Gig } from "./db/schema";

/**
 * Analytics for /analytics — GIGOS-001 §6, definitions implemented verbatim.
 * "Sent" (the denominator for every rate) = has a real proposal_sent_at
 * timestamp.
 */

export type Outcome = "lost" | "no_response" | "responded" | "won";

export interface AnalyticsData {
  kpi: {
    sent: number;
    replyRate: number | null; // %
    winRate: number | null; // %
    medianTimeToReply: number | null; // days
    avgWonValue: number | null; // $ across won-or-beyond gigs with a value
    ghostRate: number | null; // % of sent that went silent forever
    replied: number;
    won: number;
    ghosted: number;
  };
  funnel: { stage: string; count: number; pctOfSent: number }[];
  velocity: { week: string; count: number; isCurrent: boolean }[];
  weeklyGoal: number;
  fitOutcome: { outcome: Outcome; fit: number; client: string; role: string }[];
  sources: {
    platform: string;
    sent: number;
    replyRate: number;
    winRate: number;
  }[];
  budget: {
    bands: { group: string; sent: number; winRate: number | null; replyRate: number | null }[];
    rateTypes: { group: string; sent: number; winRate: number | null }[];
  };
  earnings: { month: string; won: number; paid: number }[];
  missed: {
    count: number;
    apps: { id: string; client: string; role: string; fit: number | null; kitWasReady: boolean }[];
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function pct(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

/** Did this gig ever get a genuine client reply? */
function responded(a: Gig): boolean {
  return !!a.firstResponseAt;
}

/** Did it reach won or beyond (in progress / delivered / paid)? */
function reachedWon(a: Gig): boolean {
  return (WON_STATUSES as string[]).includes(a.status) || !!a.wonAt;
}

/** Sent then silence forever — the ghost bucket. */
function wasGhosted(a: Gig): boolean {
  return a.status === "ghosted" && !!a.proposalSentAt;
}

/**
 * Funnel reach rank: how deep did this gig get?
 * 1 sent · 2 replied · 3 in discussion · 4 won · 5 paid. Closed gigs count
 * the deepest stage they hit (a reply implies stage 2 was reached).
 */
function reachRank(a: Gig): number {
  if (a.status === "paid" || a.paidAt) return 5;
  if (reachedWon(a)) return 4;
  if (a.status === "in_discussion") return 3;
  // closed or still moving — infer from history
  return responded(a) ? 2 : 1;
}

function outcomeOf(a: Gig): Outcome {
  if (reachedWon(a)) return "won";
  if (a.status === "lost") return "lost";
  if (responded(a)) return "responded";
  return "no_response";
}

export async function computeAnalytics(now = new Date()): Promise<AnalyticsData> {
  const all = await getAllApplications();
  const sent = all.filter((a) => a.proposalSentAt);

  const repliedGigs = sent.filter(responded);
  const wonGigs = sent.filter(reachedWon);
  const ghostedGigs = sent.filter(wasGhosted);

  // --- KPIs (§6: sent = the denominator for every rate)
  const ttrDays = repliedGigs
    .filter((a) => a.proposalSentAt && a.firstResponseAt)
    .map((a) => differenceInCalendarDays(a.firstResponseAt!, a.proposalSentAt!));
  const wonValues = wonGigs
    .map((a) => a.valueAmount)
    .filter((v): v is number => v != null && v > 0);

  const kpi = {
    sent: sent.length,
    replyRate: sent.length ? pct(repliedGigs.length, sent.length) : null,
    winRate: sent.length ? pct(wonGigs.length, sent.length) : null,
    medianTimeToReply: median(ttrDays),
    avgWonValue: wonValues.length
      ? Math.round(wonValues.reduce((s, v) => s + v, 0) / wonValues.length)
      : null,
    ghostRate: sent.length ? pct(ghostedGigs.length, sent.length) : null,
    replied: repliedGigs.length,
    won: wonGigs.length,
    ghosted: ghostedGigs.length,
  };

  // --- Win funnel (§6: sent → replied → in discussion → won → paid, % of sent)
  const stages = ["Sent", "Replied", "In discussion", "Won", "Paid"];
  const funnel = stages.map((stage, i) => {
    const count = sent.filter((a) => reachRank(a) >= i + 1).length;
    return { stage, count, pctOfSent: pct(count, sent.length) };
  });

  // --- Weekly velocity vs goal (ISO weeks from first proposal to now)
  const velocity: AnalyticsData["velocity"] = [];
  if (sent.length) {
    const first = sent.reduce(
      (min, a) => (a.proposalSentAt! < min ? a.proposalSentAt! : min),
      sent[0].proposalSentAt!,
    );
    let cursor = startOfISOWeek(first);
    const currentWeekStart = startOfISOWeek(now);
    while (!isBefore(currentWeekStart, cursor)) {
      const wk = cursor;
      const label = `W${getISOWeek(wk)}`;
      const count = sent.filter(
        (a) => startOfISOWeek(a.proposalSentAt!).getTime() === wk.getTime(),
      ).length;
      velocity.push({
        week: label,
        count,
        isCurrent: wk.getTime() === currentWeekStart.getTime(),
      });
      cursor = addWeeks(cursor, 1);
      if (velocity.length > 26) break; // cap at half a year of columns
    }
  }

  // --- Fit-score vs outcome (per sent gig with a score)
  const fitOutcome = sent
    .filter((a) => a.fitScore != null)
    .map((a) => ({
      outcome: outcomeOf(a),
      fit: a.fitScore!,
      client: a.client,
      role: a.gigTitle,
    }));

  // --- Platform performance (§6: the highest-value chart)
  const byPlatform = new Map<string, Gig[]>();
  for (const a of sent) {
    const list = byPlatform.get(a.platform) ?? [];
    list.push(a);
    byPlatform.set(a.platform, list);
  }
  const sources = [...byPlatform.entries()]
    .map(([platform, gigsOn]) => ({
      platform,
      sent: gigsOn.length,
      replyRate: pct(gigsOn.filter(responded).length, gigsOn.length),
      winRate: pct(gigsOn.filter(reachedWon).length, gigsOn.length),
    }))
    .sort((a, b) => b.sent - a.sent || b.winRate - a.winRate);

  // --- Budget-band outcomes (§6: win rate by budgetFit + rateType)
  const bands = (Object.keys(BUDGET_FIT_META) as BudgetFit[])
    .map((key) => {
      const gigsIn = sent.filter((a) => (a.budgetFit ?? "unknown") === key);
      return {
        group: BUDGET_FIT_META[key].label,
        sent: gigsIn.length,
        winRate: gigsIn.length ? pct(gigsIn.filter(reachedWon).length, gigsIn.length) : null,
        replyRate: gigsIn.length ? pct(gigsIn.filter(responded).length, gigsIn.length) : null,
      };
    })
    .filter((b) => b.sent > 0);
  const rateTypes = (Object.keys(RATE_TYPE_META) as RateType[])
    .map((key) => {
      const gigsIn = sent.filter((a) => a.rateType === key);
      return {
        group: RATE_TYPE_META[key].label,
        sent: gigsIn.length,
        winRate: gigsIn.length ? pct(gigsIn.filter(reachedWon).length, gigsIn.length) : null,
      };
    })
    .filter((r) => r.sent > 0);

  // --- Earnings over time (§6 NEW: won + paid value by month)
  const wonDated = all.filter((a) => a.wonAt && a.valueAmount);
  const paidDated = all.filter((a) => a.paidAt && a.valueAmount);
  const earnings: AnalyticsData["earnings"] = [];
  const monthDates = [...wonDated.map((a) => a.wonAt!), ...paidDated.map((a) => a.paidAt!)];
  if (monthDates.length) {
    const firstMonth = startOfMonth(new Date(Math.min(...monthDates.map((d) => d.getTime()))));
    const lastMonth = startOfMonth(now);
    let cursor = firstMonth;
    while (!isBefore(lastMonth, cursor)) {
      const m = cursor;
      const inMonth = (d: Date) => startOfMonth(d).getTime() === m.getTime();
      earnings.push({
        month: format(m, "MMM"),
        won: wonDated.filter((a) => inMonth(a.wonAt!)).reduce((s, a) => s + a.valueAmount!, 0),
        paid: paidDated.filter((a) => inMonth(a.paidAt!)).reduce((s, a) => s + a.valueAmount!, 0),
      });
      cursor = addMonths(cursor, 1);
      if (earnings.length > 12) break; // cap at a year of columns
    }
  }

  // --- MISSED (the attention banner): aged out in Discover before a bid went out
  const missedApps = all.filter(
    (a) => (a.status as Status) === "ghosted" && !a.proposalSentAt,
  );
  const missed = {
    count: missedApps.length,
    apps: missedApps.map((a) => ({
      id: a.id,
      client: a.client,
      role: a.gigTitle,
      fit: a.fitScore,
      kitWasReady: a.isProposalReady,
    })),
  };

  return {
    kpi,
    funnel,
    velocity,
    weeklyGoal: WEEKLY_GOAL,
    fitOutcome,
    sources,
    budget: { bands, rateTypes },
    earnings,
    missed,
  };
}
