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
});
