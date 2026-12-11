import { differenceInCalendarDays } from "date-fns";
import { FOLLOWUP_SILENT_DAYS } from "./constants";
import type { Gig } from "./db/schema";

/**
 * The Action Queue — JOBDASH-001 §6A. Ranked "what to do NOW" cards.
 * Four alert types, in severity order (the Moss lesson is #1):
 *   kit_ready   ⚠ kit prepared but application never sent (red)
 *   overdue     ⏰ live application silent > FOLLOWUP_SILENT_DAYS
 *   closing     ⌛ posting sitting unapplied long enough that it may expire
 *   next_send   ▶ the single best remaining application to send
 *
 * Snooze contract: `snoozed_until` in the future hides a card from every rule
 * until that date passes. (Deliberately separate from next_action_due, which is
 * a real task deadline — a future deadline must NOT hide a kit-ready alert.)
 */

export type ActionKind =
  | "kit_ready"
  | "overdue"
  | "unpaid"
  | "kickoff"
  | "stalled"
  | "closing"
  | "next_send";

export interface ActionItem {
  kind: ActionKind;
  app: Gig;
  /** e.g. "Kit ready, never sent", used as the card headline */
  title: string;
  /** supporting line, e.g. "silent for 21d · due 30 Jun" */
  detail: string;
  /** lower = more urgent (stable sort key) */
  rank: number;
}

/** Delivered and still unpaid after this many days: chase the invoice. */
export const UNPAID_DAYS = 7;
/** Won but not started after this many days (or past next_action_due): kick off. */
export const KICKOFF_DAYS = 3;
/** In progress with no activity for this many days: stalled. */
export const STALLED_DAYS = 10;

/** A posting waiting in to_apply this long is at risk of closing (heuristic). */
const CLOSING_AGE_DAYS = 10;

function snoozed(app: Gig, now: Date): boolean {
  return !!app.snoozedUntil && app.snoozedUntil > now;
}

function silentDays(app: Gig, now: Date): number {
  const last = app.lastActivityAt ?? app.proposalSentAt ?? app.createdAt;
  return differenceInCalendarDays(now, last);
}

export function buildActionQueue(apps: Gig[], now = new Date()): ActionItem[] {
  const items: ActionItem[] = [];
  const claimed = new Set<string>();

  // 1 ⚠ Kit ready, not submitted — open pipeline only (Moss-class risk).
  for (const app of apps) {
    if (!app.isProposalReady) continue;
    if (app.status !== "to_bid" && app.status !== "sourced") continue;
    if (snoozed(app, now)) continue;
    const waited = differenceInCalendarDays(now, app.lastActivityAt ?? app.createdAt);
    const cvGrade = (app.proposalGrade as { overall?: number } | null)?.overall;
    items.push({
      kind: "kit_ready",
      app,
      title: "Proposal ready — not sent",
      detail: `${app.pitchVariant ?? "Proposal"} drafted ${waited <= 0 ? "today" : `${waited}d ago`} · fit ${app.fitScore ?? "—"}${typeof cvGrade === "number" ? ` · pitch ${cvGrade}/100` : ""}`,
      rank: 100 - (app.fitScore ?? 0),
    });
    claimed.add(app.id);
  }

  // 2 ⏰ Follow-up overdue — applied/screening and silent too long.
  for (const app of apps) {
    if (claimed.has(app.id)) continue;
    if (app.status !== "proposal_sent" && app.status !== "in_discussion") continue;
    if (snoozed(app, now)) continue;
    const silent = silentDays(app, now);
    if (silent < FOLLOWUP_SILENT_DAYS) continue;
    items.push({
      kind: "overdue",
      app,
      title: "Follow-up overdue",
      detail: `Client silent ${silent}d in ${app.status === "in_discussion" ? "discussion" : "proposal"}${app.nextAction ? ` · ${app.nextAction}` : ""}`,
      rank: 200 - silent,
    });
    claimed.add(app.id);
  }

  // 2b Delivered, not paid: the getting-paid half of the pipeline (EVOLUTION #10).
  for (const app of apps) {
    if (claimed.has(app.id) || app.status !== "delivered" || snoozed(app, now)) continue;
    const days = differenceInCalendarDays(now, app.deliveredAt ?? app.lastActivityAt ?? app.createdAt);
    if (days < UNPAID_DAYS) continue;
    items.push({
      kind: "unpaid",
      app,
      title: "Delivered, not paid",
      detail: `Delivered ${days}d ago${app.valueAmount ? ` · $${app.valueAmount.toLocaleString("en-US")} outstanding` : ""}${app.nextAction ? ` · ${app.nextAction}` : ""}`,
      rank: 150 - days,
    });
    claimed.add(app.id);
  }

  // 2c Won, not started: contract / kickoff overdue.
  for (const app of apps) {
    if (claimed.has(app.id) || app.status !== "won" || snoozed(app, now)) continue;
    const days = differenceInCalendarDays(now, app.wonAt ?? app.lastActivityAt ?? app.createdAt);
    const pastDue = !!app.nextActionDue && app.nextActionDue < now;
    if (!pastDue && days < KICKOFF_DAYS) continue;
    items.push({
      kind: "kickoff",
      app,
      title: "Won, kick off",
      detail: `Won ${days}d ago, not started${app.nextAction ? ` · ${app.nextAction}` : ""}`,
      rank: 250 - days,
    });
    claimed.add(app.id);
  }

  // 2d In progress but quiet: stalled delivery.
  for (const app of apps) {
    if (claimed.has(app.id) || app.status !== "in_progress" || snoozed(app, now)) continue;
    const silent = silentDays(app, now);
    const pastDue = !!app.nextActionDue && app.nextActionDue < now;
    if (!pastDue && silent < STALLED_DAYS) continue;
    items.push({
      kind: "stalled",
      app,
      title: "Delivery stalled",
      detail: `No update for ${silent}d${app.nextAction ? ` · ${app.nextAction}` : ""}`,
      rank: 260 - silent,
    });
    claimed.add(app.id);
  }

  // 3 ⌛ Posting may be closing — unapplied and aging (kit-less Moss-risk).
  for (const app of apps) {
    if (claimed.has(app.id)) continue;
    if (app.status !== "to_bid") continue;
    if (snoozed(app, now)) continue;
    const age = differenceInCalendarDays(now, app.createdAt);
    if (age < CLOSING_AGE_DAYS) continue;
    items.push({
      kind: "closing",
      app,
      title: "Gig may be closing",
      detail: `No bid sent for ${age}d · fit ${app.fitScore ?? "—"}`,
      rank: 300 - age,
    });
    claimed.add(app.id);
  }

  // 4 ▶ Next application to send — the single best remaining to_apply.
  const candidates = apps
    .filter(
      (a) => !claimed.has(a.id) && a.status === "to_bid" && !snoozed(a, now),
    )
    .sort((a, b) => (b.fitScore ?? 0) - (a.fitScore ?? 0));
  if (candidates[0]) {
    const app = candidates[0];
    items.push({
      kind: "next_send",
      app,
      title: "Next proposal to send",
      detail: `Best open fit (${app.fitScore ?? "—"})${app.location ? ` · ${app.location}` : ""}`,
      rank: 400,
    });
  }

  return items.sort((a, b) => a.rank - b.rank);
}
