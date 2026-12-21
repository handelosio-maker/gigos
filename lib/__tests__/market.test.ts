import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { laneDef } from "../lanes";
import type { MarketProfile } from "../profile";
import { extractTrends, fetchDirectory, fetchMarket, rankMarket, toMarketProfile, MarketUnavailableError } from "../market";

const mp = (o: Partial<MarketProfile>): MarketProfile => ({ name: "x", username: "x", url: "", rate: null, rating: null, jobs: 0, country: null, earningsScore: 0, skills: [], ...o });
const FIX: MarketProfile[] = JSON.parse(readFileSync(new URL("./fixtures/market-shopify.json", import.meta.url), "utf8"));

describe("market", () => {
  it("toMarketProfile tolerates missing fields", () => {
    expect(toMarketProfile({ id: 1, username: "u" })).toEqual(mp({ name: "u", username: "u", url: "https://www.freelancer.com/u/u" }));
  });
  it("rankMarket keeps 3+ jobs, earnings desc, ties by jobs", () => {
    const A = mp({ name: "A", jobs: 2, earningsScore: 9 }), B = mp({ name: "B", jobs: 3, earningsScore: 5 });
    const C = mp({ name: "C", jobs: 10, earningsScore: 5 }), D = mp({ name: "D", jobs: 88, earningsScore: 6.5 }), E = mp({ name: "E" });
    expect(rankMarket([A, B, C, D, E]).map((p) => p.name)).toEqual(["D", "C", "B"]);
    expect(rankMarket(FIX)).toHaveLength(10);
  });
  it("extractTrends counts shared skills and excludes the lane word", () => {
    const top = [mp({ skills: ["WordPress", "Shopify", "HTML"] }), mp({ skills: ["WordPress", "PHP"] }), mp({ skills: ["Shopify", "WordPress"] })];
    expect(extractTrends(top, ["shopify"])).toEqual([{ skill: "WordPress", count: 3 }, { skill: "HTML", count: 1 }, { skill: "PHP", count: 1 }]);
  });
  it("fetchDirectory encodes the query and fails typed", async () => {
    const seen: string[] = [];
    const ok = (async (u: string) => { seen.push(u); return new Response(JSON.stringify({ result: { users: [{ id: 1, username: "u" }] } })); }) as unknown as typeof fetch;
    expect(await fetchDirectory("video editing", 0, ok)).toHaveLength(1);
    expect(seen[0]).toContain("query=video%20editing&limit=100&offset=0");
    const bad = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    await expect(fetchDirectory("x", 0, bad)).rejects.toBeInstanceOf(MarketUnavailableError);
  });
  it("fetchMarket uses the fixture when GIGOS_MARKET_FIXTURE is set", async () => {
    process.env.GIGOS_MARKET_FIXTURE = new URL("./fixtures/market-shopify.json", import.meta.url).pathname;
    const snap = await fetchMarket(laneDef("shopify")!);
    delete process.env.GIGOS_MARKET_FIXTURE;
    expect(snap.top).toHaveLength(10);
    expect(snap.pool).toBe(100);
    expect(snap.trends.length).toBeGreaterThan(0);
    expect(snap.trends.some((t) => t.skill.toLowerCase() === "shopify")).toBe(false);
  });
});
