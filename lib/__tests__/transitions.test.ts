import { describe, expect, it } from "vitest";
import { transitionPatch } from "../transitions";

/**
 * GIGOS-001 §3b — datetime side-effects of moving a gig through the pipeline.
 * This is the logic layer under the board drag + status changer + "mark paid".
 */

const BLANK = {
  proposalSentAt: null,
  firstResponseAt: null,
  wonAt: null,
  deliveredAt: null,
  paidAt: null,
  closedAt: null,
  closedReason: null,
};

describe("transitionPatch (§3b stamping)", () => {
  it("first move to proposal_sent stamps proposalSentAt", () => {
    const p = transitionPatch("proposal_sent", BLANK);
    expect(p.proposalSentAt).toBeInstanceOf(Date);
    expect(p.firstResponseAt).toBeUndefined();
    expect(p.wonAt).toBeUndefined();
  });

  it("in_discussion stamps the first client reply", () => {
    const p = transitionPatch("in_discussion", BLANK);
    expect(p.proposalSentAt).toBeInstanceOf(Date);
    expect(p.firstResponseAt).toBeInstanceOf(Date);
  });

  it("won stamps wonAt once and never re-stamps", () => {
    const p = transitionPatch("won", BLANK);
    expect(p.wonAt).toBeInstanceOf(Date);
    const wonAt = new Date("2026-06-01");
    const p2 = transitionPatch("in_progress", { ...BLANK, wonAt });
    expect(p2.wonAt).toBeUndefined(); // already stamped — preserved
  });

  it("paid stamps deliveredAt + paidAt (terminal success)", () => {
    const p = transitionPatch("paid", BLANK);
    expect(p.deliveredAt).toBeInstanceOf(Date);
    expect(p.paidAt).toBeInstanceOf(Date);
    expect(p.closedReason).toBeNull(); // paid is success, not closed
  });

  it("lost defaults the §6 bucket to chose_other but keeps an explicit reason", () => {
    expect(transitionPatch("lost", BLANK).closedReason).toBe("chose_other");
    expect(
      transitionPatch("lost", { ...BLANK, closedReason: "price" }).closedReason,
    ).toBe("price");
    expect(transitionPatch("ghosted", BLANK).closedReason).toBe("ghosted");
    expect(transitionPatch("withdrawn", BLANK).closedReason).toBe("withdrawn");
  });

  it("reopening out of a closed state clears reason + closedAt", () => {
    const p = transitionPatch("proposal_sent", {
      ...BLANK,
      closedAt: new Date("2026-06-27"),
      closedReason: "chose_other",
    });
    expect(p.closedReason).toBeNull();
    expect(p.closedAt).toBeNull();
  });
});
