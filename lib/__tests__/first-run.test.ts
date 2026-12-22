import { describe, expect, it } from "vitest";
import { FIRST_RUN_PATH, firstRunRedirect } from "../first-run";

const ctx = { demo: false, service: false };
describe("firstRunRedirect", () => {
  it("sends a laneless user to setup from any page", () => {
    expect(firstRunRedirect("/", false, ctx)).toBe(FIRST_RUN_PATH);
    expect(firstRunRedirect("/triage", false, ctx)).toBe(FIRST_RUN_PATH);
    expect(firstRunRedirect("/pipeline?x=1", false, ctx)).toBe(FIRST_RUN_PATH);
  });
  it("firstRunRedirect leaves system paths alone", () => {
    for (const p of ["/setup", "/setup?first=1", "/api/setup/profile", "/_next/static/a.js", "/favicon.ico", "/screens/01.png", "/unlock", "/legal/terms"]) {
      expect(firstRunRedirect(p, false, ctx)).toBeNull();
    }
  });
  it("never fires with a lane, in the demo, in the service role or on a hosted build", () => {
    expect(firstRunRedirect("/triage", true, ctx)).toBeNull();
    expect(firstRunRedirect("/triage", false, { demo: true, service: false })).toBeNull();
    expect(firstRunRedirect("/triage", false, { demo: false, service: true })).toBeNull();
    expect(firstRunRedirect("/triage", false, { demo: false, service: false, hosted: true })).toBeNull();
  });
});
