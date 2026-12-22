import { describe, expect, it } from "vitest";
import { issueForSession } from "../service/checkout";
import { applyEvent } from "../service/events";
import { MemoryKeysStore } from "../service/keys";
import { FakeStripeGateway, type CheckoutInfo } from "../service/stripe";

const info: CheckoutInfo = { sessionId: "cs_1", email: "a@b.c", company: "A GmbH", vatId: "DE123", customerId: "cus_1", subscriptionId: "sub_1", subscriptionStatus: "active", renewsAt: new Date("2027-01-22T00:00:00Z") };
const ev = (type: string, object: Record<string, unknown>) => ({ id: `evt_${type}`, type, data: { object } });

describe("the Stripe flow", () => {
  it("issues one key per subscription and writes it into Stripe metadata", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    const k1 = await issueForSession(info, store, gw);
    const k2 = await issueForSession(info, store, gw);
    expect(k2.key).toBe(k1.key);
    expect(gw.metadata.sub_1).toBe(k1.key);
    expect(k1).toMatchObject({ email: "a@b.c", company: "A GmbH", vatId: "DE123", status: "active" });
  });
  it("replayed checkout issues one key", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    gw.sessions.set("cs_1", info);
    expect(await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw)).toEqual({ handled: true, action: "issued" });
    await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw);
    expect(await store.bySubscription("sub_1")).not.toBeNull();
    expect(gw.sessions.size).toBe(1);
  });
  it("mirrors status changes and payment failures", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    gw.sessions.set("cs_1", info);
    await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw);
    expect((await applyEvent(ev("invoice.payment_failed", { subscription: "sub_1" }), store, gw)).action).toBe("past_due");
    expect((await store.bySubscription("sub_1"))?.status).toBe("past_due");
    expect((await applyEvent(ev("customer.subscription.updated", { id: "sub_1", status: "active", current_period_end: 1800000000 }), store, gw)).action).toBe("status:active");
    expect((await store.bySubscription("sub_1"))?.renewsAt?.toISOString()).toBe("2027-01-15T08:00:00.000Z");
    expect((await applyEvent(ev("customer.subscription.deleted", { id: "sub_1" }), store, gw)).action).toBe("canceled");
    expect(await applyEvent(ev("charge.refunded", {}), store, gw)).toEqual({ handled: false, action: "ignored" });
  });
  it("late checkout after cancel stays canceled", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    gw.sessions.set("cs_1", { ...info, subscriptionStatus: "canceled" });
    expect((await applyEvent(ev("customer.subscription.deleted", { id: "sub_1" }), store, gw)).action).toBe("ignored");
    await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw);
    expect((await store.bySubscription("sub_1"))?.status).toBe("canceled");
  });
});
