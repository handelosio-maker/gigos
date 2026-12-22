import { describe, expect, it } from "vitest";
import { MemoryKeysStore } from "../service/keys";
import { handleLicenseKey } from "../service/license-route";

const req = (auth?: string) => new Request("http://svc/api/license/key", { headers: auth ? { authorization: auth } : {} });

describe("GET /api/license/key", () => {
  it("answers 200 for a known key, 401 otherwise, 503 when the store fails", async () => {
    const store = new MemoryKeysStore();
    const k = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", renewsAt: new Date("2027-01-22T00:00:00Z") });
    const ok = await handleLicenseKey(req(`Bearer ${k.key}`), store);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(await ok.json()).toEqual({ ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" });
    expect((await handleLicenseKey(req(), store)).status).toBe(401);
    expect((await handleLicenseKey(req("Bearer gk_nope"), store)).status).toBe(401);
    const broken = { ...store, byKey: async () => { throw new Error("db down"); } } as unknown as MemoryKeysStore;
    expect((await handleLicenseKey(req(`Bearer ${k.key}`), broken)).status).toBe(503);
  });
});
