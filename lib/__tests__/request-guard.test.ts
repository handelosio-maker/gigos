import { describe, expect, it } from "vitest";
import { rejectCrossSite } from "../request-guard";

const req = (headers: Record<string, string>) =>
  new Request("http://localhost:3313/api/setup/profile", { method: "POST", headers, body: "{}" });
const JSON_CT = { "content-type": "application/json" };

describe("rejectCrossSite", () => {
  it("lets same-origin JSON through", () => {
    expect(rejectCrossSite(req({ ...JSON_CT, host: "localhost:3313", origin: "http://localhost:3313", "sec-fetch-site": "same-origin" }))).toBeNull();
  });
  it("lets a plain client (curl, no Origin, no Sec-Fetch-Site) through", () => {
    expect(rejectCrossSite(req({ ...JSON_CT, host: "localhost:3313" }))).toBeNull();
  });
  it("rejects a cross-site request", async () => {
    const res = rejectCrossSite(req({ ...JSON_CT, host: "localhost:3313", origin: "https://evil.example", "sec-fetch-site": "cross-site" }));
    expect(res?.status).toBe(403);
    expect(await res!.json()).toMatchObject({ ok: false });
  });
  it("rejects an Origin that is not the host, even without Sec-Fetch-Site", () => {
    expect(rejectCrossSite(req({ ...JSON_CT, host: "localhost:3313", origin: "http://localhost:9999" }))?.status).toBe(403);
  });
  it("rejects a body that is not JSON (a text/plain POST needs no CORS preflight)", () => {
    expect(rejectCrossSite(req({ "content-type": "text/plain", host: "localhost:3313" }))?.status).toBe(415);
  });
});
