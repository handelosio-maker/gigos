import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "../../proxy";
import { laneDef } from "../lanes";
import { DEFAULT_PROFILE, laneFromPick, upsertLane, writeProfile } from "../profile";
import { hasLaneCached, laneState } from "../profile-cache";

const withLane = () => upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["A", "B", "C"]));
let file = "";
beforeEach(() => {
  file = path.join(mkdtempSync(path.join(tmpdir(), "gigos-proxy-")), "profile.json");
  for (const k of ["GIGOS_DEMO", "GIGOS_ROLE", "BASIC_AUTH_USER", "BASIC_AUTH_PASS", "SYNC_DISABLED", "VERCEL"]) vi.stubEnv(k, "");
  vi.stubEnv("GIGOS_PROFILE", file);
});
afterEach(() => vi.unstubAllEnvs());

const get = (p: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`http://localhost:3313${p}`, { headers }));

describe("hasLaneCached", () => {
  it("is false when missing or corrupt, and re-reads when the file changes", () => {
    expect(hasLaneCached(file)).toBe(false);
    writeFileSync(file, "{ nope");
    expect(hasLaneCached(file)).toBe(false);
    writeProfile(withLane(), file);
    expect(hasLaneCached(file)).toBe(true);
    writeProfile(DEFAULT_PROFILE, file);
    expect(hasLaneCached(file)).toBe(false);
  });
});

describe("proxy", () => {
  it("redirects a laneless user to setup, then lets them through", () => {
    expect(get("/triage").headers.get("location")).toBe("http://localhost:3313/setup?first=1");
    expect(get("/setup").headers.get("location")).toBeNull();
    writeProfile(withLane(), file);
    expect(get("/triage").headers.get("location")).toBeNull();
  });
  it("an unreadable profile is not a missing one: no redirect, the app keeps running", () => {
    writeFileSync(file, "{ nope");
    expect(laneState(file)).toBe("unreadable");
    expect(get("/triage").headers.get("location")).toBeNull();
  });
  it("a hosted build without a profile file never redirects", () => {
    vi.stubEnv("SYNC_DISABLED", "1");
    expect(laneState(file)).toBe("none");
    expect(get("/triage").headers.get("location")).toBeNull();
  });
  it("applies basic auth before the first-run redirect", () => {
    vi.stubEnv("BASIC_AUTH_USER", "u");
    vi.stubEnv("BASIC_AUTH_PASS", "p");
    expect(get("/triage").status).toBe(401);
    expect(get("/triage", { authorization: `Basic ${btoa("u:p")}` }).status).toBe(307);
  });
});
