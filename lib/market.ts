/**
 * The market for a lane: the top 10 earners on Freelancer.com's public
 * directory and the skills they share ("trends").
 *
 * Ranking and trend extraction are pure and unit-tested on a recorded pool;
 * `fetchMarket` is the only function that touches the network, and
 * `GIGOS_MARKET_FIXTURE` replaces it with a JSON file for tests and demo.
 *
 * Read anonymously: no account, no key, nothing sent about the user.
 */

import { readFileSync } from "node:fs";
import { freelancerApi } from "./freelancer";
import type { LaneDef } from "./lanes";
import type { MarketProfile, MarketSnapshot } from "./profile";

export interface DirectoryUser {
  id: number;
  username: string;
  display_name?: string;
  hourly_rate?: number | null;
  location?: { country?: { name?: string } };
  jobs?: { name: string }[];
  reputation?: { earnings_score?: number; entire_history?: { overall?: number; complete?: number } };
}

const directoryUrl = () => `${freelancerApi()}/users/0.1/users/directory/`;
const PAGE_SIZE = 100;
const TIMEOUT_MS = 20_000;
export const MARKET_MIN_JOBS = 3;
export const MARKET_TOP = 10;
export const MARKET_TRENDS = 12;

export class MarketUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MarketUnavailableError";
  }
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** One directory entry → the fields we keep. Missing fields never throw. */
export function toMarketProfile(u: DirectoryUser): MarketProfile {
  const history = u.reputation?.entire_history;
  return {
    name: u.display_name?.trim() || u.username,
    username: u.username,
    url: `https://www.freelancer.com/u/${u.username}`,
    rate: num(u.hourly_rate),
    rating: num(history?.overall),
    jobs: num(history?.complete) ?? 0,
    country: u.location?.country?.name ?? null,
    earningsScore: num(u.reputation?.earnings_score) ?? 0,
    skills: (u.jobs ?? []).map((j) => j?.name).filter((n): n is string => typeof n === "string" && n.length > 0),
  };
}

/** Profiles with at least `minJobs` completed jobs, by earnings score desc, ties by jobs desc. */
export function rankMarket(profiles: MarketProfile[], minJobs = MARKET_MIN_JOBS, take = MARKET_TOP): MarketProfile[] {
  return profiles
    .filter((p) => p.jobs >= minJobs)
    .sort((a, b) => b.earningsScore - a.earningsScore || b.jobs - a.jobs)
    .slice(0, take);
}

/** Skills listed by the top profiles, counted once per profile, count desc then name asc. */
export function extractTrends(top: MarketProfile[], exclude: string[], take = MARKET_TRENDS): { skill: string; count: number }[] {
  const excluded = new Set(exclude.map((e) => e.toLowerCase().trim()));
  const counts = new Map<string, { skill: string; count: number }>();
  for (const p of top) {
    const seen = new Set<string>();
    for (const skill of p.skills) {
      const key = skill.toLowerCase().trim();
      if (!key || excluded.has(key) || seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key);
      if (entry) entry.count += 1;
      else counts.set(key, { skill: skill.trim(), count: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || (a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0))
    .slice(0, take);
}

/** One directory page (100 profiles). Any failure is a `MarketUnavailableError`. */
export async function fetchDirectory(query: string, offset: number, fetchImpl: typeof fetch = fetch): Promise<MarketProfile[]> {
  const url =
    `${directoryUrl()}?query=${encodeURIComponent(query)}&limit=${PAGE_SIZE}&offset=${offset}` +
    "&compact=true&reputation=true&jobs=true&sort_field=rating&sort_order=desc";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new MarketUnavailableError(`Freelancer.com answered ${res.status}`);
    const data = (await res.json()) as { result?: { users?: DirectoryUser[] } };
    const users = data?.result?.users;
    if (!Array.isArray(users)) throw new MarketUnavailableError("Freelancer.com answered without a user list");
    return users.map(toMarketProfile);
  } catch (err) {
    if (err instanceof MarketUnavailableError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new MarketUnavailableError(`Couldn't reach Freelancer.com: ${message}`);
  } finally {
    clearTimeout(timer);
  }
}

function dedupe(profiles: MarketProfile[]): MarketProfile[] {
  const seen = new Set<string>();
  return profiles.filter((p) => (seen.has(p.username) ? false : (seen.add(p.username), true)));
}

/**
 * The lane's market snapshot. Pulls the primary query, then deepens with
 * `offset=100` and the secondary queries until 10 qualify or `maxPool`
 * profiles were read. The first page failing throws; a later page failing
 * keeps what was read so far.
 */
export async function fetchMarket(
  lane: LaneDef,
  opts: { fetchImpl?: typeof fetch; maxPool?: number; now?: Date } = {},
): Promise<MarketSnapshot> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const maxPool = opts.maxPool ?? 300;
  const fixture = process.env.GIGOS_MARKET_FIXTURE;

  let pool: MarketProfile[];
  if (fixture) {
    pool = JSON.parse(readFileSync(fixture, "utf8")) as MarketProfile[];
  } else {
    pool = await fetchDirectory(lane.query, 0, fetchImpl);
    const deeper: [string, number][] = [[lane.query, PAGE_SIZE], ...lane.secondary.map((q): [string, number] => [q, 0])];
    for (const [query, offset] of deeper) {
      if (rankMarket(pool).length >= MARKET_TOP || pool.length >= maxPool) break;
      try {
        pool = dedupe([...pool, ...(await fetchDirectory(query, offset, fetchImpl))]);
      } catch {
        break;
      }
    }
  }
  pool = dedupe(pool);
  const top = rankMarket(pool);
  return {
    fetchedAt: (opts.now ?? new Date()).toISOString(),
    pool: pool.length,
    top,
    trends: extractTrends(top, [lane.query, ...lane.secondary]),
  };
}
