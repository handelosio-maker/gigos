/**
 * Live gigs for the demo: pulls ACTIVE public projects from the Freelancer.com
 * public API (no account, no key), scores them for skill + budget fit, and writes
 * the best into scout_gigs so Discover shows real, current briefs.
 *
 *   npm run demo:live            → into demo.db (the default target)
 *   tsx scripts/fetch-live-gigs.ts --real   → into the DATABASE_URL / gigos.db
 *
 * Safety: refuses to write anywhere but demo.db unless --real is passed.
 * Idempotent: scout_gigs.url is unique, re-runs skip what is already there.
 * Non-fatal by design: offline or API errors print a line and exit 0, so
 * `npm run demo` still starts.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@libsql/client";

const REAL = process.argv.includes("--real");
const url =
  process.env.DATABASE_URL ?? `file:${path.join(process.cwd(), REAL ? "gigos.db" : "demo.db")}`;
if (!REAL && !url.endsWith("demo.db")) {
  console.error(`Refusing to write live gigs to ${url} — pass --real to target a non-demo DB.`);
  process.exit(1);
}

/**
 * What YOU bid on. Read from gigos.profile.json (copy gigos.profile.example.json),
 * so a designer, a copywriter or a data engineer gets their own lane without
 * touching code. Falls back to the example profile when none exists.
 */
interface Profile {
  skills: Record<string, number>;
  offLane: string[];
  queries: string[];
  budgetFloor: { hourlyUsd: number; fixedUsd: number };
  budgetBelow: { hourlyUsd: number; fixedUsd: number };
}
function loadProfile(): Profile {
  const own = process.env.GIGOS_PROFILE ?? path.join(process.cwd(), "gigos.profile.json");
  const file = existsSync(own) ? own : path.join(process.cwd(), "gigos.profile.example.json");
  const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<Profile>;
  return {
    skills: raw.skills ?? {},
    offLane: raw.offLane ?? [],
    queries: raw.queries ?? Object.keys(raw.skills ?? {}).slice(0, 6),
    budgetFloor: raw.budgetFloor ?? { hourlyUsd: 30, fixedUsd: 1500 },
    budgetBelow: raw.budgetBelow ?? { hourlyUsd: 15, fixedUsd: 300 },
  };
}
const PROFILE = loadProfile();
const SKILLS = PROFILE.skills;
const OFF_LANE = PROFILE.offLane;
const QUERIES = PROFILE.queries;
const FX: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, AUD: 0.66, CAD: 0.73 };

interface Project {
  id: number;
  title: string;
  description?: string;
  preview_description?: string;
  seo_url: string;
  type: "fixed" | "hourly";
  budget: { minimum?: number; maximum?: number };
  currency: { code: string };
  jobs?: { name: string }[];
  time_submitted: number;
  bid_stats?: { bid_count?: number };
}

async function fetchQuery(q: string): Promise<Project[]> {
  const api =
    "https://www.freelancer.com/api/projects/0.1/projects/active/" +
    `?query=${encodeURIComponent(q)}&limit=20&full_description=true&job_details=true`;
  const res = await fetch(api, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Freelancer API ${res.status}`);
  const body = (await res.json()) as { result?: { projects?: Project[] } };
  return body.result?.projects ?? [];
}

function score(p: Project) {
  const text = `${p.title} ${(p.jobs ?? []).map((j) => j.name).join(" ")} ${p.description ?? ""}`.toLowerCase();
  const hits = Object.keys(SKILLS).filter((k) => text.includes(k));
  const skill = Math.min(55, hits.reduce((a, k) => a + SKILLS[k], 0));
  const off = OFF_LANE.some((k) => p.title.toLowerCase().includes(k));
  const usdMax = (p.budget.maximum ?? p.budget.minimum ?? 0) * (FX[p.currency.code] ?? 0);
  // Budget fit per the profile: at/above the floor is in range; under "below" is below.
  const { budgetFloor: floor, budgetBelow: low } = PROFILE;
  const inRange = p.type === "hourly" ? usdMax >= floor.hourlyUsd : usdMax >= floor.fixedUsd;
  const below = p.type === "hourly" ? usdMax < low.hourlyUsd : usdMax < low.fixedUsd;
  const budget = inRange ? 25 : below ? -15 : 5;
  const bids = p.bid_stats?.bid_count ?? 0;
  const competition = bids <= 10 ? 10 : bids <= 30 ? 5 : 0;
  const total = Math.max(5, Math.min(97, skill + budget + competition + 10 - (off ? 35 : 0)));
  const flag = inRange ? "in_range" : below ? "below" : "unknown";
  const reason =
    `Live on Freelancer.com · ${hits.slice(0, 4).join(", ") || "no stack match"}` +
    ` · ${inRange ? "budget in range" : below ? "budget below range" : "budget borderline"}` +
    ` · ${bids} bids so far`;
  return { total, flag, reason };
}

function budgetText(p: Project): string {
  const { minimum: lo, maximum: hi } = p.budget;
  const range = lo && hi ? `${lo}–${hi}` : `${lo ?? hi ?? "?"}`;
  return `${p.currency.code} ${range}${p.type === "hourly" ? "/hr" : " fixed"}`;
}

async function main() {
  let projects: Project[] = [];
  try {
    for (const q of QUERIES) projects.push(...(await fetchQuery(q)));
  } catch (err) {
    console.log(`Live gigs skipped (${err instanceof Error ? err.message : err}) — demo uses seeded briefs.`);
    return;
  }
  const seen = new Set<number>();
  projects = projects.filter((p) => !seen.has(p.id) && seen.add(p.id) && FX[p.currency.code]);

  const ranked = projects
    .map((p) => ({ p, s: score(p) }))
    .filter(({ s }) => s.total >= 40)
    .sort((a, b) => b.s.total - a.s.total)
    .slice(0, 10);

  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  let added = 0;
  try {
    for (const { p, s } of ranked) {
      const lead = p.jobs?.[0]?.name ?? "Web";
      const brief = (p.description ?? p.preview_description ?? "").replace(/\s+/g, " ").trim().slice(0, 2000);
      const r = await client.execute({
        sql: `INSERT OR IGNORE INTO scout_gigs
              (id, platform, title, client, url, score, reason, budget_flag, first_seen, status, brief_text, brief_fetched_at)
              VALUES (?, 'freelancer', ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
        args: [
          randomUUID(),
          p.title.slice(0, 140),
          `${lead} client · ${budgetText(p)}`,
          `https://www.freelancer.com/projects/${p.seo_url}`,
          s.total,
          s.reason,
          s.flag,
          p.time_submitted,
          brief || p.title,
          Math.floor(Date.now() / 1000),
        ],
      });
      added += r.rowsAffected;
    }
    // Live briefs replace the seeded ones, whose links are made up and would 404.
    if (ranked.length && !REAL) {
      await client.execute("DELETE FROM scout_gigs WHERE status = 'new' AND url NOT LIKE 'https://www.freelancer.com/projects/%'");
      await client.execute("UPDATE gigs SET brief_url = NULL WHERE brief_url IS NOT NULL");
    }
  } finally {
    client.close();
  }
  console.log(`Live gigs: ${projects.length} fetched, ${ranked.length} fit, ${added} new → ${url}`);
}

main().catch((err) => {
  console.log(`Live gigs skipped (${err instanceof Error ? err.message : err}).`);
});
