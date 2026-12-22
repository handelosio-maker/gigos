import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS } from "../fit";
import { buildAffinityProfile, titleTokens } from "../reco/profile";
import { scoreScoutJob } from "../reco/score";
import type { Gig } from "../db/schema";
import { TEST_BUCKETS } from "./fixtures/test-profile";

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

/** Default weights + the two-lane test buckets. Denominator 50+25+10+5+15 = 105. */
const OPTS = { weights: DEFAULT_WEIGHTS, buckets: TEST_BUCKETS };

/** Golden pipeline: 3 web-build + 1 design active, 1 closed (ignored). */
const PIPELINE = [
  app({ gigTitle: "Shopify website store", fitScore: 85, platform: "upwork" }),
  app({ gigTitle: "React website store", fitScore: 78 }),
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
  const p = buildAffinityProfile(PIPELINE, TEST_BUCKETS);

  it("counts only ACTIVE_STATUSES apps", () => {
    expect(p.sampleSize).toBe(4);
  });

  it("weights buckets by pipeline share, web-build first", () => {
    expect(p.buckets[0]).toEqual({ key: "web-dev", label: "Web development", weight: 0.75 });
    expect(p.buckets[1]).toEqual({ key: "design", label: "Design & branding", weight: 0.25 });
  });

  it("keeps only recurring title keywords", () => {
    // "website" ×3 and "store" ×2 recur; "shopify"/"react"/"next"/"build" appear once
    expect(p.keywords).toEqual(["website", "store"]);
  });

  it("medianFit is the middle of active fits (78,85 → 82)", () => {
    // active fits sorted: 72, 78, 85, 90 → even count → round((78+85)/2) = 82
    expect(p.medianFit).toBe(82);
  });

  it("empty pipeline → empty profile", () => {
    const empty = buildAffinityProfile([], TEST_BUCKETS);
    expect(empty).toMatchObject({ sampleSize: 0, buckets: [], keywords: [], medianFit: null });
  });
});

describe("scoreScoutJob (golden)", () => {
  const p = buildAffinityProfile(PIPELINE, TEST_BUCKETS);

  it("top-lane in-budget gig with shared keywords scores high with a full why-line", () => {
    const rec = scoreScoutJob(
      { title: "Shopify website store redesign", budgetFlag: "in_range", platform: "upwork", score: 82 },
      p,
      [],
      OPTS,
    );
    // lane web-dev = max weight → 35 · keywords 2/3 of 15 = 10 · budget 25 · platform 7 · fit 12.3 → 89.3/105 → 85
    expect(rec.score).toBe(85);
    expect(rec.excluded).toBe(false);
    expect(rec.why).toBe(
      "Matches your Web development lane · shares “website”, “store” · in budget · fit 82",
    );
  });

  it("the user's weights move the number", () => {
    const rec = scoreScoutJob(
      { title: "Shopify website store redesign", budgetFlag: "in_range", platform: "upwork", score: 82 },
      p,
      [],
      { weights: { skills: 100, budget: 0, competition: 0, engagement: 0, platform: 0 }, buckets: TEST_BUCKETS },
    );
    // lane 70 · keywords 20 · fit 12.3 → 102.3/115 → 89
    expect(rec.score).toBe(89);
    expect(rec.why).toBe("Matches your Web development lane · shares “website”, “store” · fit 82");
  });

  it("below-rate budget kills the budget points", () => {
    const ok = scoreScoutJob({ title: "Website revamp", budgetFlag: "in_range", platform: null, score: 80 }, p, [], OPTS);
    const low = scoreScoutJob({ title: "Website revamp", budgetFlag: "below", platform: null, score: 80 }, p, [], OPTS);
    // keywords 5 · fit 12 · in_range 25 → 42/105 → 40; below 3.75 → 20.75/105 → 20
    expect(ok.score).toBe(40);
    expect(ok.score - low.score).toBe(20);
  });

  it("unseen bucket scores low and says so", () => {
    const rec = scoreScoutJob(
      { title: "SEO blog content", budgetFlag: "unknown", platform: null, score: null },
      p,
      [],
      OPTS,
    );
    // lane 0 · keywords 0 · budget unknown 12.5 · platform null 0 · fit medianFit 82 → 12.3 → 24.8/105 → 24
    expect(rec.score).toBe(24);
    expect(rec.why).toBe("Low overlap with your current pipeline.");
  });

  it("never calls Other a lane in the why-line", () => {
    // A pipeline of titles outside every lane makes Other the top bucket.
    const offLane = buildAffinityProfile(
      [app({ gigTitle: "Virtual assistant" }), app({ gigTitle: "Data entry" }), app({ gigTitle: "Bookkeeping" })],
      TEST_BUCKETS,
    );
    expect(offLane.buckets[0].key).toBe("other");
    const rec = scoreScoutJob({ title: "Bookkeeping help", budgetFlag: "in_range", platform: null, score: 80 }, offLane, [], OPTS);
    expect(rec.why).not.toContain("Other lane");
    expect(rec.why).toBe("Matches in budget · fit 80");
  });

  it("§4 high-reject buckets come back excluded, ranked-last wording", () => {
    const rec = scoreScoutJob(
      { title: "Shopify website store redesign", budgetFlag: "in_range", platform: null, score: 82 },
      p,
      ["web-dev"],
      OPTS,
    );
    expect(rec.excluded).toBe(true);
    expect(rec.why).toContain("Paused — your Web development gigs");
  });

  it("empty profile (no buckets, no median) never divides by zero and falls back fit to 50", () => {
    const empty = buildAffinityProfile([], TEST_BUCKETS);
    const rec = scoreScoutJob(
      { title: "Shopify website store", budgetFlag: "in_range", platform: null, score: null },
      empty,
      [],
      OPTS,
    );
    // lane 0 (no buckets to match) · keywords 0 (none recurring) · budget 25 · fit 50→7.5 → 32.5/105 → 31
    expect(rec.score).toBe(31);
    expect(rec.excluded).toBe(false);
    expect(rec.why).toBe("Matches in budget");
  });

  it("profile with buckets but zero scored apps (medianFit null) also falls fit back to 50", () => {
    const noFit = buildAffinityProfile(
      [
        app({ gigTitle: "Shopify store build", fitScore: null }),
        app({ gigTitle: "React store setup", fitScore: null }),
      ],
      TEST_BUCKETS,
    );
    expect(noFit.medianFit).toBeNull();
    const rec = scoreScoutJob(
      { title: "Shopify store redesign", budgetFlag: "in_range", platform: null, score: null },
      noFit,
      [],
      OPTS,
    );
    // lane web-dev = max weight → 35 · keywords 1/3 of 15 = 5 · budget 25 · fit 50→7.5 → 72.5/105 → 69
    expect(rec.score).toBe(69);
    expect(rec.why).toBe(
      "Matches your Web development lane · shares “store” · in budget",
    );
  });

  it("clamps out-of-range job.score into the fit component but shows the raw score in the why-line", () => {
    const over = scoreScoutJob(
      { title: "SEO blog content", budgetFlag: "unknown", platform: null, score: 150 },
      p,
      [],
      OPTS,
    );
    // lane 0 · keywords 0 · budget unknown 12.5 · fit clamped to 100 → 15 → 27.5/105 → 26
    expect(over.score).toBe(26);
    expect(over.why).toBe("Matches fit 100"); // clamped for display too — no "fit 150"

    const under = scoreScoutJob(
      { title: "SEO blog content", budgetFlag: "in_range", platform: null, score: -50 },
      p,
      [],
      OPTS,
    );
    // lane 0 · keywords 0 · budget 25 · fit clamped to 0 → 0 → 25/105 → 24; raw -50 < 75 so no fit clause
    expect(under.score).toBe(24);
    expect(under.why).toBe("Matches in budget");
  });
});
