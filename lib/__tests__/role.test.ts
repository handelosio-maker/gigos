import { describe, expect, it } from "vitest";
import { isService, serviceRedirect, serviceRoute } from "../role";

describe("service role", () => {
  it("reads the env and knows its routes", () => {
    expect(isService({})).toBe(false);
    expect(isService({ GIGOS_ROLE: "service" })).toBe(true);
    expect(["/unlock", "/unlock/success", "/legal/terms", "/api/license/key", "/api/stripe/webhook"].every(serviceRoute)).toBe(true);
    expect(["/", "/triage", "/api/setup/profile"].some(serviceRoute)).toBe(false);
  });
  it("sends everything else to /unlock under the service role only", () => {
    expect(serviceRedirect("/triage", true)).toBe("/unlock");
    expect(serviceRedirect("/", true)).toBe("/unlock");
    expect(serviceRedirect("/unlock/success", true)).toBeNull();
    expect(serviceRedirect("/favicon.ico", true)).toBeNull();
    expect(serviceRedirect("/_next/static/x.js", true)).toBeNull();
    expect(serviceRedirect("/robots.txt", true)).toBeNull();
    expect(serviceRedirect("/api/pitch/1/proposal.pdf", true)).toBe("/unlock");
    expect(serviceRedirect("/a/x.y", true)).toBe("/unlock");
    expect(serviceRedirect("/api/scout-brief/x.y", true)).toBe("/unlock");
    expect(serviceRedirect("/triage", false)).toBeNull();
  });
});
