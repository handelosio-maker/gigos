import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, scoreBrief } from "../fit";
import { laneDef } from "../lanes";
import { DEFAULT_PROFILE, laneFromPick, mergedSkills, upsertLane } from "../profile";
import { applyProfileToDb, fitChanged } from "../profile-apply";

async function memDb() { const client = createClient({ url: ":memory:" }); await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") }); return client; }
const P = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["WordPress", "Website Design", "eCommerce"]));
const GIGS = "insert into gigs (id, client, gig_title, fit_score, fit_band, status) values ('g1','c','t',80,'strong','to_bid'),('g2','c','t',60,'stretch','to_bid'),('g3','c','t',40,'skip','to_bid'),('g4','c','t',null,null,'to_bid')";

describe("applyProfileToDb", () => {
  it("fitChanged detects what changed, measuring a first save against the defaults", () => {
    // No previous profile: the lane's skills differ from the empty defaults, the default cut-offs do not.
    expect(fitChanged(null, P)).toEqual({ rescore: true, reband: false });
    expect(fitChanged(null, { ...P, fit: { ...P.fit, cutoffs: { strong: 80, stretch: 60 } } })).toEqual({ rescore: true, reband: true });
    expect(fitChanged(P, P)).toEqual({ rescore: false, reband: false });
    expect(fitChanged(P, { ...P, fit: { ...P.fit, cutoffs: { strong: 70, stretch: 40 } } })).toEqual({ rescore: false, reband: true });
    expect(fitChanged(P, { ...P, offLane: ["logo"] })).toEqual({ rescore: true, reband: false });
  });
  it("re-bands gigs with a score and re-scores open scout gigs", async () => {
    const client = await memDb();
    await client.execute(GIGS);
    await client.execute("insert into scout_gigs (id, platform, title, url, score, reason, budget_flag, status, brief_text) values ('s1','freelancer','WordPress theme fix','u1',50,'Live on Freelancer.com · x · budget in range · 4 bids so far','in_range','new','Fix our WordPress theme'),('s2','freelancer','Old','u2',50,'r','in_range','dismissed','x'),('s3','scraper','Generous WordPress build','u3',50,'imported','above','new','WordPress build, big budget')");
    const next = { ...P, fit: { weights: { ...DEFAULT_WEIGHTS, skills: 80 }, cutoffs: { strong: 70, stretch: 45 } } };
    const r = await applyProfileToDb(client, P, next);
    expect(r).toEqual({ rebanded: 3, rescored: 2 });
    const bands = (await client.execute("select id, fit_band from gigs order by id")).rows.map((x) => x.fit_band);
    expect(bands).toEqual(["strong", "stretch", "skip", null]);
    const scoring = { skills: mergedSkills(next), offLane: next.offLane, weights: next.fit.weights };
    const expected = scoreBrief({ title: "WordPress theme fix", text: "Fix our WordPress theme", budgetFlag: "in_range", bids: 4 }, scoring).total;
    // A stored "above" budget flag counts as in budget, never as unknown.
    const generous = scoreBrief({ title: "Generous WordPress build", text: "WordPress build, big budget", budgetFlag: "in_range", bids: null }, scoring).total;
    const rows = (await client.execute("select id, score from scout_gigs order by id")).rows;
    expect(rows).toEqual([{ id: "s1", score: expected }, { id: "s2", score: 50 }, { id: "s3", score: generous }]);
  });
  it("a first save on an existing database re-bands with the new cut-offs", async () => {
    const client = await memDb();
    await client.execute(GIGS);
    const r = await applyProfileToDb(client, null, { ...P, fit: { ...P.fit, cutoffs: { strong: 80, stretch: 60 } } });
    expect(r.rebanded).toBe(3);
    const bands = (await client.execute("select id, fit_band from gigs order by id")).rows.map((x) => x.fit_band);
    expect(bands).toEqual(["strong", "stretch", "skip", null]);
  });
  it("full re-applies everything even when nothing changed", async () => {
    const client = await memDb();
    await client.execute(GIGS);
    await client.execute("insert into scout_gigs (id, platform, title, url, score, reason, budget_flag, status, brief_text) values ('s1','freelancer','WordPress theme fix','u1',5,'r','in_range','new','Fix our WordPress theme')");
    expect(await applyProfileToDb(client, P, P)).toEqual({ rebanded: 0, rescored: 0 });
    expect(await applyProfileToDb(client, P, P, { full: true })).toEqual({ rebanded: 3, rescored: 1 });
  });
});
