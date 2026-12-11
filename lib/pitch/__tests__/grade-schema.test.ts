import { describe, expect, it } from "vitest";
import { extractJsonObject, gradeTone, validateProposalGrade } from "../grade-schema";

const VALID = {
  overall: 72,
  subscores: { clarity: 60, relevance: 80, pricing: 75, scope: 72, cta: 70 },
  matched_keywords: ["Shopify Plus", "conversion"],
  missing_keywords: ["Klaviyo"],
  red_flags: [],
  improvements: ["Lead with the Shopify Plus rebuild result in the hook"],
  verdict: "Credible build proposal, pricing needs a firmer anchor.",
};

describe("validateProposalGrade", () => {
  it("accepts a valid grade and passes fields through", () => {
    const g = validateProposalGrade(VALID);
    expect(g.overall).toBe(72);
    expect(g.subscores.relevance).toBe(80);
    expect(g.improvements).toHaveLength(1);
  });

  it("clamps out-of-range scores to 0–100", () => {
    const g = validateProposalGrade({
      ...VALID,
      overall: 140,
      subscores: { ...VALID.subscores, clarity: -10 },
    });
    expect(g.overall).toBe(100);
    expect(g.subscores.clarity).toBe(0);
  });

  it("rejects a grade with no verdict or no improvements", () => {
    expect(() => validateProposalGrade({ ...VALID, verdict: "" })).toThrow();
    expect(() => validateProposalGrade({ ...VALID, improvements: [] })).toThrow();
  });

  it("rejects non-numeric subscores and caps list lengths", () => {
    expect(() =>
      validateProposalGrade({ ...VALID, subscores: { ...VALID.subscores, cta: "high" } }),
    ).toThrow();
    const g = validateProposalGrade({
      ...VALID,
      missing_keywords: Array.from({ length: 40 }, (_, i) => `kw${i}`),
    });
    expect(g.missing_keywords).toHaveLength(20);
  });
});

describe("extractJsonObject", () => {
  it("unwraps fenced and preambled replies", () => {
    const json = JSON.stringify(VALID);
    expect(extractJsonObject(json)).toBe(json);
    expect(extractJsonObject("Here you go:\n```json\n" + json + "\n```")).toBe(json);
  });

  it("throws when no object is present", () => {
    expect(() => extractJsonObject("no json here")).toThrow();
  });
});

describe("gradeTone", () => {
  it("matches the app's fit-band thresholds", () => {
    expect(gradeTone(80)).toBe("#2E9E6A");
    expect(gradeTone(60)).toBe("#B8962A");
    expect(gradeTone(30)).toBe("#C2410C");
  });
});
