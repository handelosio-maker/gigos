import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkLicense, licenseVerdict, readLicenseCache, refreshLicenseIfStale, resolvePlan, verdictFrom, writeLicenseCache, type LicenseCache } from "../license";

const KEY = "gk_" + "a".repeat(32);
const day = 24 * 3600_000;
const at = (iso: string) => new Date(iso);
const cache = (o: Partial<LicenseCache>): LicenseCache => ({ key: KEY, status: "active", renewsAt: "2027-01-22T00:00:00.000Z", checkedAt: "2026-12-22T12:00:00.000Z", ...o });
const tmp = () => path.join(mkdtempSync(path.join(tmpdir(), "gigos-lic-")), "gigos.license.json");
const service = (status: number, body: unknown, seen: string[] = []) =>
  (async (u: string, init?: RequestInit) => { seen.push(`${u} ${new Headers(init?.headers).get("authorization")}`); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;

describe("verdictFrom", () => {
  it("has no key, a bad key, an unchecked key", () => {
    expect(verdictFrom(undefined, null, at("2026-12-22T12:00:00Z"))).toEqual({ tier: "free", reason: "no key", needsCheck: false });
    expect(verdictFrom("nope", null, at("2026-12-22T12:00:00Z"))).toEqual({ tier: "free", reason: "key is not a GigOS key", needsCheck: false });
    expect(verdictFrom(KEY, null, at("2026-12-22T12:00:00Z"))).toEqual({ tier: "free", reason: "key not checked yet", needsCheck: true });
    expect(verdictFrom(KEY, cache({ key: "gk_" + "b".repeat(32) }), at("2026-12-22T12:00:00Z")).needsCheck).toBe(true);
  });
  it("is Pro while fresh, Pro-but-recheck when stale", () => {
    expect(verdictFrom(KEY, cache({}), at("2026-12-23T11:00:00Z"))).toEqual({ tier: "pro", reason: null, needsCheck: false });
    expect(verdictFrom(KEY, cache({}), at("2026-12-23T13:00:00Z"))).toEqual({ tier: "pro", reason: null, needsCheck: true });
  });
  it("grace holds for 7 days", () => {
    const failing = cache({ failedAt: "2026-12-23T12:00:00.000Z" });
    expect(verdictFrom(KEY, failing, new Date(at("2026-12-22T12:00:00Z").getTime() + 7 * day)).tier).toBe("pro");
  });
  it("grace ends with a dated reason, but only after a real failure", () => {
    const later = new Date(at("2026-12-22T12:00:00Z").getTime() + 7 * day + 1);
    // Nothing has tried since the good check: still Pro, and worth a check.
    expect(verdictFrom(KEY, cache({}), later)).toEqual({ tier: "pro", reason: null, needsCheck: true });
    // A failed attempt after the good check: the grace clock has run out.
    const v = verdictFrom(KEY, cache({ failedAt: "2026-12-25T12:00:00.000Z" }), later);
    expect(v).toEqual({ tier: "free", reason: "couldn't reach the GigOS service since 2026-12-22", needsCheck: true });
  });
  it("names the status when the subscription is not active", () => {
    expect(verdictFrom(KEY, cache({ status: "past_due" }), at("2026-12-22T13:00:00Z"))).toEqual({ tier: "free", reason: "subscription payment is past due", needsCheck: false });
    expect(verdictFrom(KEY, cache({ status: "canceled" }), at("2026-12-24T13:00:00Z"))).toEqual({ tier: "free", reason: "subscription canceled", needsCheck: true });
    expect(verdictFrom(KEY, cache({ status: "unknown" }), at("2026-12-22T13:00:00Z")).reason).toBe("key not accepted");
  });
});

describe("checkLicense", () => {
  it("writes the cache on 200 and on 401, leaves it alone on failure", async () => {
    const file = tmp();
    const seen: string[] = [];
    const now = at("2026-12-22T12:00:00Z");
    const ok = await checkLicense(KEY, { serviceUrl: "http://svc", fetchImpl: service(200, { ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" }, seen), now, file });
    expect(ok).toEqual(cache({}));
    expect(seen[0]).toBe(`http://svc/api/license/key Bearer ${KEY}`);
    expect(readLicenseCache(file)).toEqual(cache({}));
    expect(await checkLicense(KEY, { serviceUrl: "http://svc", fetchImpl: service(401, { ok: false }), now, file })).toMatchObject({ status: "unknown" });
    writeLicenseCache(cache({}), file);
    const later = at("2026-12-23T12:00:00Z");
    expect(await checkLicense(KEY, { serviceUrl: "http://svc", fetchImpl: service(500, {}), now: later, file })).toBeNull();
    // A failure keeps the good check and records when the attempt failed.
    expect(readLicenseCache(file)).toEqual({ ...cache({}), failedAt: "2026-12-23T12:00:00.000Z" });
    writeFileSync(file, "{ nope");
    expect(readLicenseCache(file)).toBeNull();
  });
});

describe("licenseVerdict and resolvePlan", () => {
  it("never calls the service without a key, and checks once when stale", async () => {
    const file = tmp();
    const seen: string[] = [];
    const fetchImpl = service(200, { ok: true, status: "active", renewsAt: null }, seen);
    expect(await licenseVerdict({ key: undefined, serviceUrl: "http://svc", fetchImpl, file })).toEqual({ tier: "free", reason: "no key" });
    expect(seen).toEqual([]);
    expect(await licenseVerdict({ key: KEY, serviceUrl: "http://svc", fetchImpl, file, now: at("2026-12-22T12:00:00Z") })).toEqual({ tier: "pro", reason: null });
    expect(seen).toHaveLength(1);
    expect(await licenseVerdict({ key: KEY, serviceUrl: "http://svc", fetchImpl, file, now: at("2026-12-22T13:00:00Z") })).toEqual({ tier: "pro", reason: null });
    expect(seen).toHaveLength(1);
  });
  it("refreshLicenseIfStale checks once when stale and never when fresh or keyless", async () => {
    const file = tmp();
    const seen: string[] = [];
    const fetchImpl = service(200, { ok: true, status: "active", renewsAt: null }, seen);
    const env = { GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: "http://svc", GIGOS_KEY: KEY };
    writeLicenseCache(cache({}), file);
    await refreshLicenseIfStale(env, { fetchImpl, file, now: at("2026-12-22T13:00:00Z") });
    expect(seen).toEqual([]);
    await refreshLicenseIfStale(env, { fetchImpl, file, now: at("2026-12-24T13:00:00Z") });
    expect(seen).toHaveLength(1);
    await refreshLicenseIfStale({ ...env, GIGOS_KEY: undefined }, { fetchImpl, file, now: at("2026-12-30T13:00:00Z") });
    expect(seen).toHaveLength(1);
  });
  it("resolvePlan is Pro with no I/O while the switch is off", async () => {
    const seen: string[] = [];
    const r = await resolvePlan({}, { fetchImpl: service(500, {}, seen), file: tmp() });
    expect(r.plan.tier).toBe("pro");
    expect(seen).toEqual([]);
  });
  it("resolvePlan is Free with the reason once the switch is on and the service says canceled", async () => {
    const file = tmp();
    writeLicenseCache(cache({ status: "canceled", checkedAt: "2026-12-22T12:00:00.000Z" }), file);
    const r = await resolvePlan({ GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: "http://svc", GIGOS_KEY: KEY }, { fetchImpl: service(500, {}), file, now: at("2026-12-22T13:00:00Z") });
    expect(r).toEqual({ plan: { tier: "free", maxLanes: 1, perLane: 10 }, reason: "subscription canceled" });
  });
});
