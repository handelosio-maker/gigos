import { describe, expect, it } from "vitest";
import { laneDef } from "../lanes";
import { DEFAULT_PROFILE, laneFromPick, upgradeV1, upsertLane } from "../profile";
import { bucketOf, gigBucketsFor } from "../buckets";

describe("lane buckets", () => {
  const p = upsertLane(upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["WordPress", "Website Design", "eCommerce"])), laneFromPick(laneDef("copywriting")!, ["Article Writing", "Translation", "Content Writing"]));
  it("one bucket per lane plus Other, in lane order", () => {
    expect(gigBucketsFor(p).map((b) => b.key)).toEqual(["shopify", "copywriting", "other"]);
    expect(bucketOf("WordPress site speed fix", gigBucketsFor(p))).toEqual({ key: "shopify", label: "Shopify / e-commerce" });
    expect(bucketOf("Translation of our brochure", gigBucketsFor(p)).key).toBe("copywriting");
    expect(bucketOf("Logo for a bakery", gigBucketsFor(p))).toEqual({ key: "other", label: "Other" });
  });
  it("buckets escape trend names", () => {
    const q = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("web-dev")!, ["C++", "UI/UX", "Node.js"]));
    expect(bucketOf("c++ parser", gigBucketsFor(q)).key).toBe("web-dev");
    expect(bucketOf("nodexjs", gigBucketsFor(q)).key).toBe("other");
  });
  it("matches lane terms at a word start only", () => {
    const ai = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("ai-automation")!, ["Chatbot", "Automation", "Python"]));
    expect(bucketOf("Email newsletter for our shop", gigBucketsFor(ai)).key).toBe("other");
    expect(bucketOf("Maintain our Shopify theme", gigBucketsFor(ai)).key).toBe("other");
    expect(bucketOf("AI agent for support", gigBucketsFor(ai)).key).toBe("ai-automation");
    expect(bucketOf("Automation of invoices", gigBucketsFor(ai)).key).toBe("ai-automation");
  });
  it("a v1 profile yields one bucket from its skills", () => {
    const v1 = upgradeV1({ skills: { react: 12, shopify: 14 }, queries: ["react"] });
    expect(gigBucketsFor(v1).map((b) => b.key)).toEqual(["my-lane", "other"]);
    expect(bucketOf("Shopify theme", gigBucketsFor(v1)).label).toBe("My lane");
  });
  it("no lanes means only Other", () => {
    expect(gigBucketsFor(DEFAULT_PROFILE)).toHaveLength(1);
  });
});
