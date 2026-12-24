import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { laneDef } from "../lanes";
import { DEFAULT_PROFILE, laneFromPick, upgradeV1, upsertLane } from "../profile";
import { fetchLiveGigs } from "../live-gigs";
import { FREE, PRO } from "../plan";

const project = (id: number, title: string, max: number, bids = 3) => ({ id, title, description: `${title} brief`, seo_url: `p/${id}`, type: "fixed", budget: { minimum: 100, maximum: max }, currency: { code: "USD" }, jobs: [{ name: "Shopify" }], time_submitted: 1, bid_stats: { bid_count: bids } });
const api = (byQuery: Record<string, unknown[]>) => (async (u: string) => { const q = decodeURIComponent(new URL(u).searchParams.get("query")!); return new Response(JSON.stringify({ result: { projects: byQuery[q] ?? [] } })); }) as unknown as typeof fetch;

async function memDb() { const client = createClient({ url: ":memory:" }); await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") }); return client; }

describe("fetchLiveGigs", () => {
  it("keeps up to perLane per lane and reports per lane", async () => {
    const client = await memDb();
    const p = upsertLane(upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["Shopify Plus", "Liquid", "Klaviyo"])), laneFromPick(laneDef("copywriting")!, ["Article Writing", "Blog", "SEO Writing"]));
    const shop = Array.from({ length: 15 }, (_, i) => project(i + 1, `Shopify Plus store ${i}`, 3000));
    const copy = [project(100, "Article writing for a blog", 2000), project(101, "Data entry", 50, 80)];
    const r = await fetchLiveGigs({ client, profile: p, perLane: 10, fetchImpl: api({ "shopify plus": shop, "article writing": copy, blog: copy }) });
    expect(r.lanes.map((l) => [l.laneId, l.fetched, l.kept, l.added])).toEqual([["shopify", 15, 10, 10], ["copywriting", 2, 1, 1]]);
    const n = await client.execute("select count(*) as n from scout_gigs");
    expect(n.rows[0].n).toBe(11);
  });
  it("searches the lane's own word first, though the trend list never offers it", async () => {
    const client = await memDb();
    const p = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["HTML", "Website Design", "CSS"]));
    const asked: string[] = [];
    const spy = (async (u: string) => { asked.push(new URL(u).searchParams.get("query")!); return api({ shopify: [project(1, "Shopify store redesign", 3000)] })(u); }) as unknown as typeof fetch;
    const r = await fetchLiveGigs({ client, profile: p, fetchImpl: spy });
    expect(asked).toEqual(["shopify", "html", "website design", "css"]);
    expect(r.lanes[0].kept).toBe(1);
  });
  it("asks once when the lane's word is also a trend, and skips it when an old profile has none", async () => {
    const asked: string[] = [];
    const spy = (async (u: string) => { asked.push(new URL(u).searchParams.get("query")!); return api({})(u); }) as unknown as typeof fetch;
    await fetchLiveGigs({ client: await memDb(), profile: upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["HTML", "Shopify", "CSS"])), fetchImpl: spy });
    expect(asked).toEqual(["shopify", "html", "css"]);
    asked.length = 0;
    await fetchLiveGigs({ client: await memDb(), profile: upgradeV1({ skills: { react: 12 }, queries: ["react"] }), fetchImpl: spy });
    expect(asked).toEqual(["react"]);
  });
  it("reports skipped when the API is down and writes nothing", async () => {
    const client = await memDb();
    const p = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["A", "B", "C"]));
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    const r = await fetchLiveGigs({ client, profile: p, fetchImpl: down });
    expect(r.lanes).toEqual([]);
    expect(r.skipped).toContain("fetch failed");
  });
});

describe("fetchLiveGigs and the plan", () => {
  it("switch off keeps every lane", async () => {
    const client = await memDb();
    const p = upsertLane(upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["Shopify Plus", "Liquid", "Klaviyo"])), laneFromPick(laneDef("copywriting")!, ["Article Writing", "Blog", "SEO Writing"]));
    const shop = Array.from({ length: 15 }, (_, i) => project(i + 1, `Shopify Plus store ${i}`, 3000));
    const copy = [project(100, "Article writing for a blog", 2000)];
    const r = await fetchLiveGigs({ client, profile: p, fetchImpl: api({ "shopify plus": shop, "article writing": copy }) });
    expect(r.lanes.map((l) => l.laneId)).toEqual(["shopify", "copywriting"]);
    expect(r.lanes[0].kept).toBe(10);
    expect(r).toMatchObject({ plan: "pro", skippedLanes: [], notice: null });
  });
  it("Pro asks for 50 and keeps 50", async () => {
    const client = await memDb();
    const p = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["Shopify Plus", "Liquid", "Klaviyo"]));
    const seen: string[] = [];
    const sixty = Array.from({ length: 60 }, (_, i) => project(i + 1, `Shopify Plus store ${i}`, 3000));
    const spy = (async (u: string) => { seen.push(u); return api({ "shopify plus": sixty })(u); }) as unknown as typeof fetch;
    const r = await fetchLiveGigs({ client, profile: p, plan: PRO, fetchImpl: spy });
    expect(seen[0]).toContain("limit=50");
    expect(r.lanes[0]).toMatchObject({ fetched: 60, kept: 50, added: 50 });
  });
  it("Free fetches the first lane only and says who is waiting", async () => {
    const client = await memDb();
    const p = upsertLane(upsertLane(upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["A", "B", "C"])), laneFromPick(laneDef("copywriting")!, ["D", "E", "F"])), laneFromPick(laneDef("design")!, ["G", "H", "I"]));
    const seen: string[] = [];
    const spy = (async (u: string) => { seen.push(u); return api({})(u); }) as unknown as typeof fetch;
    const r = await fetchLiveGigs({ client, profile: p, plan: FREE, fetchImpl: spy });
    expect(r.lanes.map((l) => l.laneId)).toEqual(["shopify"]);
    expect(seen.map((u) => new URL(u).searchParams.get("query"))).toEqual(["shopify", "a", "b", "c"]);
    expect(seen.every((u) => u.startsWith("https://www.freelancer.com/api/"))).toBe(true);
    expect(r.skippedLanes).toEqual(["Copywriting & content", "Design & branding"]);
    expect(r.notice).toBe("Copywriting & content and 1 more lane wait for a key");
    expect(seen[0]).toContain("limit=20");
  });
});
