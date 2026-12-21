import { describe, expect, it } from "vitest";
import { LANES, laneDef, otherLane, resolveLane } from "../lanes";

describe("lanes", () => {
  it("has 12 curated lanes with unique ids", () => {
    expect(LANES).toHaveLength(12);
    expect(new Set(LANES.map((l) => l.id)).size).toBe(12);
    expect(laneDef("shopify")).toMatchObject({ label: "Shopify / e-commerce", query: "shopify", secondary: ["ecommerce"] });
  });
  it("otherLane slugs and lowercases", () => {
    expect(otherLane("  Video Editing ")).toEqual({ id: "other:video-editing", label: "Video Editing", query: "video editing", secondary: [] });
  });
  it("resolveLane handles both forms", () => {
    expect(resolveLane("copywriting")?.label).toBe("Copywriting & content");
    expect(resolveLane("other:3D Printing")?.query).toBe("3d printing");
    expect(resolveLane("nope")).toBeUndefined();
  });
});
