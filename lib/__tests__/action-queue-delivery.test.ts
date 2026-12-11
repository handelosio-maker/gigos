import { describe, expect, it } from "vitest";
import { buildActionQueue, KICKOFF_DAYS, STALLED_DAYS, UNPAID_DAYS } from "../action-queue";
import type { Gig } from "../db/schema";

/** EVOLUTION #10: every status that can carry next_action_due has a rule that fires. */
const NOW = new Date("2026-12-11T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

function gig(over: Partial<Gig>): Gig {
  return {
    id: Math.random().toString(36).slice(2),
    client: "Co",
    gigTitle: "Build",
    platform: "contra",
    fitScore: 80,
    status: "won",
    isProposalReady: false,
    createdAt: daysAgo(60),
    lastActivityAt: null,
    proposalSentAt: null,
    wonAt: null,
    deliveredAt: null,
    snoozedUntil: null,
    nextAction: null,
    nextActionDue: null,
    pitchVariant: null,
    proposalGrade: null,
    location: null,
    valueAmount: null,
    ...over,
  } as Gig;
}

describe("action queue: won → in_progress → delivered", () => {
  it("flags a delivered gig unpaid past UNPAID_DAYS", () => {
    const g = gig({ status: "delivered", deliveredAt: daysAgo(UNPAID_DAYS + 2), valueAmount: 3200 });
    const [item] = buildActionQueue([g], NOW);
    expect(item).toMatchObject({ kind: "unpaid", app: g });
    expect(item.detail).toContain("$3,200 outstanding");
  });

  it("does not flag a freshly delivered gig", () => {
    const g = gig({ status: "delivered", deliveredAt: daysAgo(UNPAID_DAYS - 1) });
    expect(buildActionQueue([g], NOW)).toEqual([]);
  });

  it("flags a won gig not started after KICKOFF_DAYS", () => {
    const g = gig({ status: "won", wonAt: daysAgo(KICKOFF_DAYS + 1) });
    expect(buildActionQueue([g], NOW)[0]).toMatchObject({ kind: "kickoff" });
  });

  it("flags a fresh won gig when its next_action_due has passed", () => {
    const g = gig({ status: "won", wonAt: daysAgo(1), nextActionDue: daysAgo(0.5), nextAction: "Send contract" });
    const [item] = buildActionQueue([g], NOW);
    expect(item.kind).toBe("kickoff");
    expect(item.detail).toContain("Send contract");
  });

  it("flags an in-progress gig with no update past STALLED_DAYS", () => {
    const g = gig({ status: "in_progress", lastActivityAt: daysAgo(STALLED_DAYS + 3) });
    expect(buildActionQueue([g], NOW)[0]).toMatchObject({ kind: "stalled" });
  });

  it("leaves an active in-progress gig alone", () => {
    const g = gig({ status: "in_progress", lastActivityAt: daysAgo(2) });
    expect(buildActionQueue([g], NOW)).toEqual([]);
  });

  it("respects snooze on the new rules", () => {
    const g = gig({ status: "delivered", deliveredAt: daysAgo(30), snoozedUntil: daysAgo(-2) });
    expect(buildActionQueue([g], NOW)).toEqual([]);
  });

  it("ranks unpaid money above follow-ups and kickoff", () => {
    const unpaid = gig({ status: "delivered", deliveredAt: daysAgo(9) });
    const kick = gig({ status: "won", wonAt: daysAgo(5) });
    const follow = gig({ status: "proposal_sent", lastActivityAt: daysAgo(20), proposalSentAt: daysAgo(20) });
    const kinds = buildActionQueue([kick, follow, unpaid], NOW).map((i) => i.kind);
    expect(kinds[0]).toBe("unpaid");
    expect(kinds.indexOf("overdue")).toBeLessThan(kinds.indexOf("kickoff"));
  });

  it("never flags paid gigs", () => {
    const g = gig({ status: "paid", deliveredAt: daysAgo(40), nextActionDue: daysAgo(10) });
    expect(buildActionQueue([g], NOW)).toEqual([]);
  });
});
