import { describe, expect, it } from "vitest";
import { companySimilarity, matchApplication, roleSimilarity } from "../match";
import { makeApp } from "./fixtures";

describe("companySimilarity", () => {
  it("treats legal-suffix variants of the same name as identical", () => {
    expect(companySimilarity("Acme GmbH", "Acme")).toBe(1);
  });

  it("returns a low score for unrelated client names", () => {
    expect(companySimilarity("Zeta Corp", "Acme Inc")).toBeLessThan(0.65);
  });
});

describe("roleSimilarity", () => {
  it("scores a role that is a subset of the other highly", () => {
    expect(roleSimilarity("Senior Backend Engineer (m/f/d)", "Backend Engineer")).toBeGreaterThanOrEqual(0.9);
  });

  it("scores unrelated roles low", () => {
    expect(roleSimilarity("Backend Engineer", "Sales Manager")).toBeLessThan(0.5);
  });
});

describe("matchApplication", () => {
  it("matches a single candidate at the exact client with high confidence", () => {
    const apps = [makeApp({ id: "app-1", client: "Acme", gigTitle: "Engineer" })];
    const result = matchApplication({ client: "Acme", gig_title: null }, apps);
    expect(result).not.toBeNull();
    expect(result!.gigId).toBe("app-1");
    expect(result!.method).toBe("client");
    expect(result!.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it("disambiguates two gigs at the same client by role", () => {
    const apps = [
      makeApp({ id: "backend", client: "Acme", gigTitle: "Backend Engineer" }),
      makeApp({ id: "frontend", client: "Acme", gigTitle: "Frontend Engineer" }),
    ];
    const result = matchApplication(
      { client: "Acme", gig_title: "Senior Backend Engineer (m/f/d)" },
      apps,
    );
    expect(result).not.toBeNull();
    expect(result!.gigId).toBe("backend");
    expect(result!.method).toBe("client+role");
  });

  it("returns null when client similarity is below the matching threshold", () => {
    const apps = [makeApp({ id: "app-1", client: "Acme Inc" })];
    const result = matchApplication({ client: "Zeta Corp", gig_title: null }, apps);
    expect(result).toBeNull();
  });

  it("returns null when the classification has no client at all", () => {
    const apps = [makeApp({ id: "app-1", client: "Acme" })];
    const result = matchApplication({ client: null, gig_title: "Engineer" }, apps);
    expect(result).toBeNull();
  });
});
