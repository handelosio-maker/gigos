import { describe, expect, it } from "vitest";
import { deriveFitBand, fitBandFor, gigBucket } from "../constants";

describe("gigBucket (gig types)", () => {
  it("matches an SEO blog brief to the Content / SEO bucket", () => {
    expect(gigBucket("SEO blog content refresh + newsletter").key).toBe("content");
  });

  it("matches a Next.js build to the Web / app build bucket", () => {
    expect(gigBucket("Next.js marketing site build").key).toBe("web");
  });

  it("matches an AI agent integration to the Automation / AI bucket", () => {
    expect(gigBucket("Zapier → custom AI agent integration").key).toBe("automation");
  });

  it("falls back to other for unrecognised titles", () => {
    expect(gigBucket("Virtual assistant, data entry").key).toBe("other");
  });
});

describe("deriveFitBand", () => {
  it("returns null for a null/undefined score", () => {
    expect(deriveFitBand(null)).toBeNull();
    expect(deriveFitBand(undefined)).toBeNull();
  });

  it("buckets scores at the >=75 / >=50 boundaries", () => {
    expect(deriveFitBand(75)).toBe("strong");
    expect(deriveFitBand(74)).toBe("stretch");
    expect(deriveFitBand(50)).toBe("stretch");
    expect(deriveFitBand(49)).toBe("skip");
  });
});

describe("fitBandFor", () => {
  it("prefers an explicit valid band over the derived score", () => {
    expect(fitBandFor("strong", 10)).toBe("strong");
  });

  it("falls back to deriving from score when band is invalid/missing", () => {
    expect(fitBandFor(null, 80)).toBe("strong");
    expect(fitBandFor("bogus", 10)).toBe("skip");
  });
});
