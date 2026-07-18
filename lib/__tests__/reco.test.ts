import { describe, expect, it } from "vitest";
import { buildAffinityProfile, titleTokens } from "../reco/profile";
import { RECO_WEIGHTS, scoreScoutJob } from "../reco/score";
import type { Gig } from "../db/schema";

/** Minimal app factory — only fields the profile reads. */
function app(over: Partial<Gig>): Gig {
  return {
    id: Math.random().toString(36).slice(2),
    client: "Co",
    gigTitle: "Operations Associate",
    platform: "scraper",
    fitScore: 80,
    budgetFit: "in_range",
    status: "proposal_sent",
    ...over,
  } as Gig;
}

/** Golden pipeline: 3 web-build + 1 design active, 1 closed (ignored). */
const PIPELINE = [
  app({ gigTitle: "Shopify website store", fitScore: 85, platform: "upwork" }),
  app({ gigTitle: "Webflow website store", fitScore: 78 }),
  app({ gigTitle: "Next.js website build", fitScore: 72, budgetFit: "above" }),
  app({ gigTitle: "Brand identity design", fitScore: 90, status: "in_discussion" }),
  app({ gigTitle: "Marketing one-pager", status: "lost" }), // not ACTIVE → excluded
];

describe("titleTokens", () => {
  it("lowercases, drops gender markers and stopwords", () => {
    expect(titleTokens("Senior Operations Manager (m/w/d) — Berlin")).toEqual([
      "operations",
      "manager",
    ]);
    expect(titleTokens(null)).toEqual([]);
  });
});

describe("buildAffinityProfile (golden)", () => {
  const p = buildAffinityProfile(PIPELINE);

  it("counts only ACTIVE_STATUSES apps", () => {
    expect(p.sampleSize).toBe(4);
  });

  it("weights buckets by pipeline share, web-build first", () => {
    expect(p.buckets[0]).toEqual({ key: "web", label: "Web / app build", weight: 0.75 });
    expect(p.buckets[1]).toEqual({ key: "design", label: "Design / brand", weight: 0.25 });
  });

  it("keeps only recurring title keywords", () => {
    // "website" ×3 and "store" ×2 recur; "shopify"/"webflow"/"next"/"build" appear once
    expect(p.keywords).toEqual(["website", "store"]);
  });

  it("medianFit is the middle of active fits (78,85 → 82)", () => {
    // active fits sorted: 72, 78, 85, 90 → even count → round((78+85)/2) = 82
    expect(p.medianFit).toBe(82);
  });

  it("empty pipeline → empty profile", () => {
    const empty = buildAffinityProfile([]);
    expect(empty).toMatchObject({ sampleSize: 0, buckets: [], keywords: [], medianFit: null });
  });
});

describe("scoreScoutJob (golden)", () => {
  const p = buildAffinityProfile(PIPELINE);

  it("top-lane in-budget gig with shared keywords scores high with a full why-line", () => {
    const rec = scoreScoutJob(
      { title: "Shopify website store redesign", budgetFlag: "in_range", platform: "upwork", score: 82 },
      p,
    );
    // bucket web = max weight → 35 · keywords 2/3 of 15 = 10 · budget 20 · platform 7 · fit 12.3
    expect(rec.score).toBe(84);
    expect(rec.excluded).toBe(false);
    expect(rec.why).toBe(
      "Matches your Web / app build lane · shares “website”, “store” · in budget · fit 82",
    );
  });

  it("below-rate budget kills the budget points", () => {
    const ok = scoreScoutJob({ title: "Website revamp", budgetFlag: "in_range", platform: null, score: 80 }, p);
    const low = scoreScoutJob({ title: "Website revamp", budgetFlag: "below", platform: null, score: 80 }, p);
    // in_range 20 → below 3
    expect(ok.score - low.score).toBe(RECO_WEIGHTS.budget - 3);
  });

  it("unseen bucket scores low and says so", () => {
    const rec = scoreScoutJob(
      { title: "SEO blog content", budgetFlag: "unknown", platform: null, score: null },
      p,
    );
    // bucket 0 · keywords 0 · budget unknown 10 · platform null 0 · fit medianFit 82 → 12.3 → 22
    expect(rec.score).toBe(22);
    expect(rec.why).toBe("Low overlap with your current pipeline.");
  });

  it("§4 high-reject buckets come back excluded, ranked-last wording", () => {
    const rec = scoreScoutJob(
      { title: "Shopify website store redesign", budgetFlag: "in_range", platform: null, score: 82 },
      p,
      ["web"],
    );
    expect(rec.excluded).toBe(true);
    expect(rec.why).toContain("Paused — your Web / app build gigs");
  });

  it("empty profile (no buckets, no median) never divides by zero and falls back fit to 50", () => {
    const empty = buildAffinityProfile([]);
    const rec = scoreScoutJob(
      { title: "Shopify website store", budgetFlag: "in_range", platform: null, score: null },
      empty,
    );
    // bucket 0 (no buckets to match) · keywords 0 (none recurring) · budget 20 · fit 50→7.5
    expect(rec.score).toBe(28);
    expect(rec.excluded).toBe(false);
    expect(rec.why).toBe("Matches in budget");
  });

  it("profile with buckets but zero scored apps (medianFit null) also falls fit back to 50", () => {
    const noFit = buildAffinityProfile([
      app({ gigTitle: "Shopify store build", fitScore: null }),
      app({ gigTitle: "Webflow store setup", fitScore: null }),
    ]);
    expect(noFit.medianFit).toBeNull();
    const rec = scoreScoutJob(
      { title: "Shopify store redesign", budgetFlag: "in_range", platform: null, score: null },
      noFit,
    );
    // bucket web = max weight → 35 · keywords 1/3 of 15 = 5 · budget 20 · fit 50→7.5 = 67.5→68
    expect(rec.score).toBe(68);
    expect(rec.why).toBe(
      "Matches your Web / app build lane · shares “store” · in budget",
    );
  });

  it("clamps out-of-range job.score into the fit component but shows the raw score in the why-line", () => {
    const over = scoreScoutJob(
      { title: "SEO blog content", budgetFlag: "unknown", platform: null, score: 150 },
      p,
    );
    // bucket 0 · keywords 0 · budget unknown 10 · fit clamped to 100 → 15 = 25
    expect(over.score).toBe(25);
    expect(over.why).toBe("Matches fit 100"); // clamped for display too — no "fit 150"

    const under = scoreScoutJob(
      { title: "SEO blog content", budgetFlag: "in_range", platform: null, score: -50 },
      p,
    );
    // bucket 0 · keywords 0 · budget 20 · fit clamped to 0 → 0 = 20; raw -50 < 75 so no fit clause
    expect(under.score).toBe(20);
    expect(under.why).toBe("Matches in budget");
  });
});
