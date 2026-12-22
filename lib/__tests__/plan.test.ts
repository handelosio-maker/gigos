import { describe, expect, it } from "vitest";
import { FREE, LAUNCH, PRO, lanesAllowed, planFor } from "../plan";
import { GATE_LINE, proLive, serviceUrl, unlockUrl } from "../pro";

describe("the switch", () => {
  it("is off until a URL exists, and env can flip it", () => {
    expect(unlockUrl({})).toBe("");
    expect(proLive({})).toBe(false);
    expect(unlockUrl({ GIGOS_UNLOCK_URL: "https://gigos.example/unlock" })).toBe("https://gigos.example/unlock");
    expect(proLive({ GIGOS_UNLOCK_URL: "https://gigos.example/unlock" })).toBe(true);
    expect(serviceUrl({ GIGOS_SERVICE_URL: "http://127.0.0.1:4100/" })).toBe("http://127.0.0.1:4100");
    expect(GATE_LINE).toBe("10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key.");
  });
});

describe("planFor", () => {
  it("is today's behaviour for everyone while the switch is off", () => {
    expect(planFor(false, null)).toEqual({ plan: LAUNCH, reason: null });
    expect(planFor(false, { tier: "free", reason: "canceled" })).toEqual({ plan: LAUNCH, reason: null });
    expect(LAUNCH).toEqual({ tier: "pro", maxLanes: null, perLane: 10 });
  });
  it("follows the license once the switch is on", () => {
    expect(planFor(true, null)).toEqual({ plan: FREE, reason: "no key" });
    expect(planFor(true, { tier: "pro", reason: null })).toEqual({ plan: PRO, reason: null });
    expect(planFor(true, { tier: "free", reason: "canceled" })).toEqual({ plan: FREE, reason: "canceled" });
  });
  it("lanesAllowed caps only the free plan", () => {
    expect(lanesAllowed(FREE, 3)).toBe(1);
    expect(lanesAllowed(FREE, 0)).toBe(0);
    expect(lanesAllowed(PRO, 3)).toBe(3);
    expect(FREE).toEqual({ tier: "free", maxLanes: 1, perLane: 10 });
    expect(PRO).toEqual({ tier: "pro", maxLanes: null, perLane: 50 });
  });
});
