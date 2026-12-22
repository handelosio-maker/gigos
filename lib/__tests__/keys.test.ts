import { describe, expect, it } from "vitest";
import { KEY_RE, newKey } from "../service/key-format";
import { MemoryKeysStore, stripeStatusToKeyStatus } from "../service/keys";

describe("keys", () => {
  it("newKey has the format and does not repeat", () => {
    const a = newKey(), b = newKey();
    expect(a).toMatch(KEY_RE);
    expect(b).toMatch(KEY_RE);
    expect(a).not.toBe(b);
  });
  it("maps Stripe statuses onto three", () => {
    expect(["trialing", "active"].map(stripeStatusToKeyStatus)).toEqual(["active", "active"]);
    expect(["past_due", "unpaid", "incomplete"].map(stripeStatusToKeyStatus)).toEqual(["past_due", "past_due", "past_due"]);
    expect(["canceled", "incomplete_expired", "weird"].map(stripeStatusToKeyStatus)).toEqual(["canceled", "canceled", "canceled"]);
    // paused is not the end of a subscription: it must not become the terminal state
    expect(stripeStatusToKeyStatus("paused")).toBe("past_due");
  });
  it("issue is idempotent per subscription and setStatus mirrors", async () => {
    const store = new MemoryKeysStore();
    const k1 = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
    const k2 = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
    expect(k2.key).toBe(k1.key);
    expect(k1.status).toBe("active");
    expect(await store.byKey(k1.key)).toEqual(k1);
    expect(await store.byKey("gk_nope")).toBeNull();
    const c = await store.setStatus("sub_1", "canceled");
    expect(c?.status).toBe("canceled");
    expect(await store.setStatus("sub_9", "active")).toBeNull();
  });
  it("canceled is terminal: a late active or past_due never revives a key", async () => {
    const store = new MemoryKeysStore();
    await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
    await store.setStatus("sub_1", "canceled");
    expect((await store.setStatus("sub_1", "active"))?.status).toBe("canceled");
    expect((await store.setStatus("sub_1", "past_due"))?.status).toBe("canceled");
  });
  it("purgeCanceledBefore removes only long-canceled rows", async () => {
    const store = new MemoryKeysStore();
    const old = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_old" });
    const recent = await store.issue({ email: "b@b.c", stripeCustomerId: "cus_2", stripeSubscriptionId: "sub_recent" });
    const live = await store.issue({ email: "c@b.c", stripeCustomerId: "cus_3", stripeSubscriptionId: "sub_live" });
    await store.setStatus("sub_old", "canceled");
    await store.setStatus("sub_recent", "canceled");
    (await store.bySubscription("sub_old"))!.updatedAt = new Date("2026-01-01T00:00:00Z");
    expect(await store.purgeCanceledBefore(new Date("2026-06-01T00:00:00Z"))).toBe(1);
    expect(await store.byKey(old.key)).toBeNull();
    expect(await store.byKey(recent.key)).not.toBeNull();
    expect(await store.byKey(live.key)).not.toBeNull();
  });
});
