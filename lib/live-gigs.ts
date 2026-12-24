/**
 * Live gigs: pulls ACTIVE public projects from the Freelancer.com public API
 * (no account, no key) for every lane's queries, scores them with the user's
 * skills, off-lane words and weights, and writes the best `perLane` into
 * `scout_gigs` so Discover shows real, current briefs.
 *
 * Idempotent: `scout_gigs.url` is unique, re-runs skip what is already there.
 * Never throws for network trouble: the first request failing returns
 * `{ lanes: [], skipped }`; a later failure ends that lane with what it has.
 */

import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { budgetFlagFor, scoreBrief } from "./fit";
import { freelancerApi } from "./freelancer";
import { LAUNCH, lanesAllowed, type Plan, type PlanTier } from "./plan";
import { laneQueries, mergedSkills, type ProfileV2 } from "./profile";

export interface LaneFetchResult {
  laneId: string;
  label: string;
  fetched: number;
  kept: number;
  added: number;
}

export interface LiveGigsResult {
  lanes: LaneFetchResult[];
  /** Human reason when the API was unreachable and nothing was fetched. */
  skipped?: string;
  /** The plan the fetch ran under. */
  plan: PlanTier;
  /** Labels of the lanes past the plan's lane limit, not fetched. */
  skippedLanes: string[];
  /** One line about the waiting lanes, for both doors to print as is. */
  notice: string | null;
}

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

const projectsUrl = () => `${freelancerApi()}/projects/0.1/projects/active/`;
const FX: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, AUD: 0.66, CAD: 0.73 };
export const PROJECT_URL_PREFIX = "https://www.freelancer.com/projects/";

async function fetchQuery(q: string, fetchImpl: typeof fetch, limit: number): Promise<Project[]> {
  const api = `${projectsUrl()}?query=${encodeURIComponent(q)}&limit=${limit}&full_description=true&job_details=true`;
  const res = await fetchImpl(api, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Freelancer API ${res.status}`);
  const body = (await res.json()) as { result?: { projects?: Project[] } };
  return body.result?.projects ?? [];
}

function budgetText(p: Project): string {
  const { minimum: lo, maximum: hi } = p.budget;
  const range = lo && hi ? `${lo}–${hi}` : `${lo ?? hi ?? "?"}`;
  return `${p.currency.code} ${range}${p.type === "hourly" ? "/hr" : " fixed"}`;
}

/** One line for the doors: which lanes wait for a key. */
export function waitingNotice(skippedLanes: string[]): string | null {
  if (skippedLanes.length === 0) return null;
  if (skippedLanes.length === 1) return `${skippedLanes[0]} waits for a key`;
  const more = skippedLanes.length - 1;
  return `${skippedLanes[0]} and ${more} more lane${more > 1 ? "s" : ""} wait for a key`;
}

export async function fetchLiveGigs(opts: {
  client: Client;
  profile: ProfileV2;
  /** Free, Pro, or (switch off) today's launch plan. */
  plan?: Plan;
  perLane?: number;
  minScore?: number;
  replaceSeeded?: boolean;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<LiveGigsResult> {
  const { client, profile, plan = LAUNCH, minScore = 40, replaceSeeded = false, fetchImpl = fetch, now = new Date() } = opts;
  const perLane = opts.perLane ?? plan.perLane;
  const limit = Math.max(20, perLane);
  const allowed = lanesAllowed(plan, profile.lanes.length);
  const skippedLanes = profile.lanes.slice(allowed).map((l) => l.label);
  const base = { plan: plan.tier, skippedLanes, notice: waitingNotice(skippedLanes) };
  const scoring = { skills: mergedSkills(profile), offLane: profile.offLane, weights: profile.fit.weights };
  const lanes: LaneFetchResult[] = [];
  const written = new Set<string>();
  let firstRequest = true;
  let anyKept = false;

  for (const lane of profile.lanes.slice(0, allowed)) {
    const projects: Project[] = [];
    const seen = new Set<number>();
    for (const q of laneQueries(lane)) {
      let got: Project[];
      try {
        got = await fetchQuery(q, fetchImpl, limit);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (firstRequest) return { ...base, lanes: [], skipped: `Couldn't reach Freelancer.com (${message}) — nothing fetched.` };
        break;
      }
      firstRequest = false;
      for (const p of got) {
        if (seen.has(p.id) || !FX[p.currency.code]) continue;
        seen.add(p.id);
        projects.push(p);
      }
    }

    const ranked = projects
      .filter((p) => !written.has(`${PROJECT_URL_PREFIX}${p.seo_url}`))
      .map((p) => {
        const usdMax = (p.budget.maximum ?? p.budget.minimum ?? 0) * (FX[p.currency.code] ?? 0);
        const budgetFlag = budgetFlagFor(p.type === "hourly" ? "hourly" : "fixed", usdMax, profile.budgetFloor, profile.budgetBelow);
        const text = `${(p.jobs ?? []).map((j) => j.name).join(" ")} ${p.description ?? p.preview_description ?? ""}`;
        const bids = p.bid_stats?.bid_count ?? null;
        return { p, budgetFlag, s: scoreBrief({ title: p.title, text, budgetFlag, bids }, scoring) };
      })
      .filter(({ s }) => s.total >= minScore)
      .sort((a, b) => b.s.total - a.s.total)
      .slice(0, perLane);

    let added = 0;
    for (const { p, budgetFlag, s } of ranked) {
      const url = `${PROJECT_URL_PREFIX}${p.seo_url}`;
      const lead = p.jobs?.[0]?.name ?? lane.label;
      const brief = (p.description ?? p.preview_description ?? "").replace(/\s+/g, " ").trim().slice(0, 2000);
      const r = await client.execute({
        sql: `INSERT OR IGNORE INTO scout_gigs
              (id, platform, title, client, url, score, reason, budget_flag, first_seen, status, brief_text, brief_fetched_at)
              VALUES (?, 'freelancer', ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
        args: [
          randomUUID(),
          p.title.slice(0, 140),
          `${lead} client · ${budgetText(p)}`,
          url,
          s.total,
          `Live on Freelancer.com · ${s.reason}`,
          budgetFlag,
          p.time_submitted,
          brief || p.title,
          Math.floor(now.getTime() / 1000),
        ],
      });
      added += r.rowsAffected;
      written.add(url);
    }
    if (ranked.length) anyKept = true;
    lanes.push({ laneId: lane.id, label: lane.label, fetched: projects.length, kept: ranked.length, added });
  }

  // Live briefs replace the seeded ones, whose links are made up and would 404.
  if (anyKept && replaceSeeded) {
    await client.execute(`DELETE FROM scout_gigs WHERE status = 'new' AND url NOT LIKE '${PROJECT_URL_PREFIX}%'`);
    await client.execute("UPDATE gigs SET brief_url = NULL WHERE brief_url IS NOT NULL");
  }
  return { ...base, lanes };
}
