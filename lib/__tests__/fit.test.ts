import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, budgetFlagFor, matchesKeyword, scoreBrief, validateFit } from "../fit";
import { deriveFitBand, fitBandFor } from "../constants";

const SKILLS = { shopify: 14, react: 12, "next.js": 14 };

describe("matchesKeyword", () => {
  it("matches at a word start only", () => {
    expect(matchesKeyword("send me an email", "ai")).toBe(false);
    expect(matchesKeyword("ai agent for support", "ai")).toBe(true);
    expect(matchesKeyword("reactjs developer", "react")).toBe(true);
    expect(matchesKeyword("closeout sale page", "seo")).toBe(false);
  });
  it("matchesKeyword escapes regex characters", () => {
    expect(matchesKeyword("node.js api build", "node.js")).toBe(true);
    expect(matchesKeyword("c++ developer", "c++")).toBe(true);
    expect(matchesKeyword("nodexjs api", "node.js")).toBe(false);
  });
});

describe("scoreBrief", () => {
  it("scores a strong in-range brief with default weights", () => {
    const r = scoreBrief({ title: "Shopify store rebuild with Next.js", text: "", budgetFlag: "in_range", bids: 4 }, { skills: SKILLS, offLane: [], weights: DEFAULT_WEIGHTS });
    expect(r.hits).toEqual(["shopify", "next.js"]);
    expect(r.total).toBe(78); // (35+25+10)/90
    expect(r.reason).toBe("shopify, next.js · budget in range · 4 bids so far");
  });
  it("drops the competition weight when bids are unknown", () => {
    const r = scoreBrief({ title: "Shopify store rebuild with Next.js", text: "", budgetFlag: "in_range", bids: null }, { skills: SKILLS, offLane: [], weights: DEFAULT_WEIGHTS });
    expect(r.total).toBe(75); // (35+25)/80
  });
  it("penalises off-lane and below-budget briefs to the floor", () => {
    const r = scoreBrief({ title: "Logo design", text: "", budgetFlag: "below", bids: 50 }, { skills: SKILLS, offLane: ["logo"], weights: DEFAULT_WEIGHTS });
    expect(r.total).toBe(5);
  });
  it("follows the user's weights", () => {
    const r = scoreBrief({ title: "shopify react next.js", text: "", budgetFlag: "below", bids: 90 }, { skills: SKILLS, offLane: [], weights: { skills: 100, budget: 0, competition: 0, engagement: 0, platform: 0 } });
    expect(r.total).toBe(97);
  });
});

describe("budgetFlagFor", () => {
  const floor = { hourlyUsd: 30, fixedUsd: 1500 }, below = { hourlyUsd: 15, fixedUsd: 300 };
  it("classifies hourly and fixed against the floors", () => {
    expect(budgetFlagFor("hourly", 35, floor, below)).toBe("in_range");
    expect(budgetFlagFor("hourly", 10, floor, below)).toBe("below");
    expect(budgetFlagFor("fixed", 800, floor, below)).toBe("unknown");
  });
});

describe("validateFit", () => {
  it("accepts defaults and rejects bad input", () => {
    expect(validateFit({ weights: DEFAULT_WEIGHTS, cutoffs: { strong: 75, stretch: 50 } }).cutoffs.strong).toBe(75);
    expect(() => validateFit({ weights: { ...DEFAULT_WEIGHTS, skills: -1 }, cutoffs: { strong: 75, stretch: 50 } })).toThrow("Weights must be whole numbers of 0 or more");
    expect(() => validateFit({ weights: { skills: 0, budget: 0, competition: 0, engagement: 0, platform: 0 }, cutoffs: { strong: 75, stretch: 50 } })).toThrow("At least one weight must be above 0");
    expect(() => validateFit({ weights: DEFAULT_WEIGHTS, cutoffs: { strong: 50, stretch: 75 } })).toThrow("Stretch must be below Strong");
    expect(() => validateFit({ weights: DEFAULT_WEIGHTS, cutoffs: { strong: 101, stretch: 50 } })).toThrow("Cut-offs must be between 1 and 100");
  });
});

describe("bands with cut-offs", () => {
  it("uses the given cut-offs and keeps the defaults", () => {
    expect(deriveFitBand(74)).toBe("stretch");
    expect(deriveFitBand(74, { strong: 70, stretch: 40 })).toBe("strong");
    expect(deriveFitBand(null)).toBeNull();
    expect(fitBandFor(null, 45, { strong: 70, stretch: 40 })).toBe("stretch");
    expect(fitBandFor("skip", 99)).toBe("skip");
  });
});
