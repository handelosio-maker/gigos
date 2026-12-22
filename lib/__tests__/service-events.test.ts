import { describe, expect, it } from "vitest";
import { applyEvent } from "../service/events";
import { newKey } from "../service/key-format";
import { MemoryKeysStore } from "../service/keys";
import { FakeStripeGateway } from "../service/stripe";
import { currentPeriodEnd } from "../service/stripe-real";

const ev = (type: string, object: Record<string, unknown>) => ({ id: `evt_${type}`, type, data: { object } });
const seeded = async () => {
  const store = new MemoryKeysStore();
  await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
  return { store, gw: new FakeStripeGateway() };
};

describe("applyEvent edges", () => {
  it("marks past_due for an invoice in the current API shape (parent.subscription_details)", async () => {
    const { store, gw } = await seeded();
    const invoice = { id: "in_1", parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } };
    expect((await applyEvent(ev("invoice.payment_failed", invoice), store, gw)).action).toBe("past_due");
  });
  it("a stale subscription.updated does not revive a canceled key", async () => {
    const { store, gw } = await seeded();
    await applyEvent(ev("customer.subscription.deleted", { id: "sub_1" }), store, gw);
    await applyEvent(ev("customer.subscription.updated", { id: "sub_1", status: "active" }), store, gw);
    expect((await store.bySubscription("sub_1"))?.status).toBe("canceled");
  });
  it("a late payment_failed does not move a canceled key to past_due", async () => {
    const { store, gw } = await seeded();
    await applyEvent(ev("customer.subscription.deleted", { id: "sub_1" }), store, gw);
    await applyEvent(ev("invoice.payment_failed", { subscription: "sub_1" }), store, gw);
    expect((await store.bySubscription("sub_1"))?.status).toBe("canceled");
  });
});

describe("currentPeriodEnd", () => {
  it("reads the subscription, then the first item, else null", () => {
    expect(currentPeriodEnd({ current_period_end: 5, items: { data: [{ current_period_end: 9 }] } })).toBe(5);
    expect(currentPeriodEnd({ items: { data: [{ current_period_end: 9 }] } })).toBe(9);
    expect(currentPeriodEnd({ items: { data: [] } })).toBeNull();
  });
});

describe("newKey rejection sampling", () => {
  it("skips bytes >= 248 and draws again", () => {
    let call = 0;
    const key = newKey((n) => new Uint8Array(n).fill(call++ === 0 ? 248 : 247));
    expect(key).toBe("gk_" + "z".repeat(32));
    expect(call).toBe(2);
  });
});
