import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { laneDef } from "../lanes";
import { DEFAULT_WEIGHTS } from "../fit";
import { laneFromPick, mergedQueries, mergedSkills, readPreviousProfile, readProfile, readProfileSafe, upgradeV1, upsertLane, writeProfile, DEFAULT_PROFILE } from "../profile";

const V1 = { name: "A", headline: "h", profilePath: "~/r.html", skills: { react: 12, shopify: 14 }, offLane: ["logo"], queries: ["react"], budgetFloor: { hourlyUsd: 40, fixedUsd: 2000 }, budgetBelow: { hourlyUsd: 15, fixedUsd: 300 } };

describe("profile v2", () => {
  it("upgrades a v1 file to one lane and default fit", () => {
    const p = upgradeV1(V1);
    expect(p.version).toBe(2);
    expect(p.lanes).toEqual([{ id: "my-lane", label: "My lane", query: "", trends: [], queries: ["react"], skills: { react: 12, shopify: 14 }, pickedAt: expect.any(String) }]);
    expect(p.fit.weights).toEqual(DEFAULT_WEIGHTS);
    expect(p.budgetFloor.hourlyUsd).toBe(40);
  });
  it("readProfile returns defaults when the file is missing and upgrades v1 on disk", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-"));
    expect(readProfile(path.join(dir, "none.json"))).toEqual(DEFAULT_PROFILE);
    writeFileSync(path.join(dir, "v1.json"), JSON.stringify(V1));
    expect(readProfile(path.join(dir, "v1.json")).lanes[0].id).toBe("my-lane");
  });
  it("readProfile reports a corrupt file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-"));
    const f = path.join(dir, "bad.json");
    writeFileSync(f, "{ not json");
    expect(() => readProfile(f)).toThrow(`Could not read ${f}`);
  });
  it("readProfileSafe falls back to the defaults and reports the problem", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-"));
    const f = path.join(dir, "bad.json");
    writeFileSync(f, "{ not json");
    const r = readProfileSafe(f);
    expect(r.profile).toEqual(DEFAULT_PROFILE);
    expect(r.error).toContain(`Could not read ${f}`);
    expect(readProfileSafe(path.join(dir, "none.json"))).toEqual({ profile: DEFAULT_PROFILE, error: null });
  });
  it("readPreviousProfile gives null with a warning for an unreadable file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-"));
    const f = path.join(dir, "bad.json");
    writeFileSync(f, "{ not json");
    const r = readPreviousProfile(f);
    expect(r.prev).toBeNull();
    expect(r.warning).toContain(`Could not read ${f}`);
    expect(readPreviousProfile(path.join(dir, "none.json"))).toEqual({ prev: null, warning: null });
    writeFileSync(path.join(dir, "v1.json"), JSON.stringify(V1));
    expect(readPreviousProfile(path.join(dir, "v1.json")).prev?.lanes[0].id).toBe("my-lane");
  });
  it("laneFromPick builds queries and skills from the 3 trends", () => {
    const lane = laneFromPick(laneDef("shopify")!, ["WordPress", "Website Design", "eCommerce"]);
    expect(lane.queries).toEqual(["wordpress", "website design", "ecommerce"]);
    expect(lane.skills).toEqual({ wordpress: 14, "website design": 14, ecommerce: 14, shopify: 10 });
  });
  it("upsertLane replaces by id and merges skills/queries across lanes", () => {
    const a = laneFromPick(laneDef("shopify")!, ["WordPress", "HTML", "eCommerce"]);
    const b = laneFromPick(laneDef("wordpress")!, ["WordPress", "PHP", "Elementor"]);
    let p = upsertLane(upsertLane(DEFAULT_PROFILE, a), b);
    expect(p.lanes.map((l) => l.id)).toEqual(["shopify", "wordpress"]);
    expect(mergedSkills(p).wordpress).toBe(14);
    expect(mergedQueries(p)).toEqual(["wordpress", "html", "ecommerce", "php", "elementor"]);
    p = upsertLane(p, { ...a, trends: ["Shopify Plus", "Liquid", "Klaviyo"] });
    expect(p.lanes).toHaveLength(2);
    expect(p.lanes[0].trends[0]).toBe("Shopify Plus");
  });
  it("writeProfile round-trips and validates", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-"));
    const f = path.join(dir, "p.json");
    const p = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("design")!, ["Logo Design", "Branding", "Illustration"]));
    writeProfile(p, f);
    expect(readProfile(f)).toEqual(p);
    expect(() => writeProfile({ ...p, fit: { ...p.fit, cutoffs: { strong: 40, stretch: 60 } } }, f)).toThrow("Stretch must be below Strong");
  });
});
