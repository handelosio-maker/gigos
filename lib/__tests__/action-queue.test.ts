import { describe, expect, it } from "vitest";
import { buildActionQueue } from "../action-queue";
import type { Gig } from "../db/schema";

const NOW = new Date("2026-07-18T00:00:00Z");

/** Minimal app factory — only the fields the queue reads. */
function app(over: Partial<Gig>): Gig {
  return {
    id: Math.random().toString(36).slice(2),
    client: "Co",
    gigTitle: "Operations Associate",
    platform: "scraper",
    fitScore: 80,
    status: "to_bid",
    isProposalReady: false,
    createdAt: NOW,
    lastActivityAt: null,
    proposalSentAt: null,
    snoozedUntil: null,
    nextAction: null,
    pitchVariant: null,
    proposalGrade: null,
    location: null,
    ...over,
  } as Gig;
}

describe("buildActionQueue", () => {
  it("flags a proposal-ready, unsent app in an open pipeline as kit_ready", () => {
    const a = app({ status: "to_bid", isProposalReady: true, fitScore: 90 });
    const items = buildActionQueue([a], NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "kit_ready", app: a });
  });

  it("does not flag kit_ready for a closed-status app even if isProposalReady", () => {
    const a = app({ status: "won", isProposalReady: true });
    expect(buildActionQueue([a], NOW)).toEqual([]);
  });

  it("flags a sent app silent past FOLLOWUP_SILENT_DAYS as overdue", () => {
    const a = app({
      status: "proposal_sent",
      lastActivityAt: new Date("2026-07-10T00:00:00Z"), // 8 days silent
    });
    const items = buildActionQueue([a], NOW);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("overdue");
  });

  it("does not flag a sent app silent under the threshold", () => {
    const a = app({
      status: "proposal_sent",
      lastActivityAt: new Date("2026-07-15T00:00:00Z"), // 3 days silent
    });
    expect(buildActionQueue([a], NOW)).toEqual([]);
  });

  it("flags an unapplied to_bid app aging past the closing threshold", () => {
    const a = app({
      status: "to_bid",
      createdAt: new Date("2026-07-05T00:00:00Z"), // 13 days old
    });
    const items = buildActionQueue([a], NOW);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("closing");
  });

  it("picks the single highest-fit remaining to_bid app as next_send", () => {
    const low = app({ id: "low", status: "to_bid", fitScore: 40, createdAt: NOW });
    const high = app({ id: "high", status: "to_bid", fitScore: 95, createdAt: NOW });
    const items = buildActionQueue([low, high], NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "next_send", app: high });
  });

  it("a snoozed-into-the-future app is hidden from every rule", () => {
    const a = app({
      status: "to_bid",
      isProposalReady: true,
      snoozedUntil: new Date("2026-08-01T00:00:00Z"),
    });
    expect(buildActionQueue([a], NOW)).toEqual([]);
  });

  it("claims an app for the first rule it matches so it never double-counts", () => {
    // kit_ready AND (were it not claimed) a next_send candidate — must appear once.
    const a = app({ status: "to_bid", isProposalReady: true, fitScore: 99 });
    const items = buildActionQueue([a], NOW);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("kit_ready");
  });

  it("sorts the combined queue by ascending rank (most urgent first)", () => {
    const kitReady = app({ id: "kr", status: "to_bid", isProposalReady: true, fitScore: 50 });
    const overdue = app({
      id: "od",
      status: "proposal_sent",
      lastActivityAt: new Date("2026-07-01T00:00:00Z"),
    });
    const items = buildActionQueue([overdue, kitReady], NOW);
    expect(items.map((i) => i.kind)).toEqual(["kit_ready", "overdue"]);
  });

  it("empty input yields an empty queue", () => {
    expect(buildActionQueue([], NOW)).toEqual([]);
  });
});
