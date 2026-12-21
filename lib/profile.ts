/**
 * `gigos.profile.json`, version 2: who the freelancer is, the lanes they bid
 * in (each with the 3 trends they picked and a cached market snapshot), the
 * words they never want, their rate floors and their fit settings.
 *
 * A v1 file (flat `skills`/`queries`, no `version`) is read as one lane
 * called "My lane" and rewritten as v2 the first time setup saves.
 *
 * No `server-only`, no database: `tsx` scripts and route handlers share it.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_FIT, validateFit, type FitSettings, type Floors } from "./fit";
import type { LaneDef } from "./lanes";

export type { Floors } from "./fit";

export interface MarketProfile {
  name: string;
  username: string;
  url: string;
  rate: number | null;
  rating: number | null;
  jobs: number;
  country: string | null;
  earningsScore: number;
  skills: string[];
}

export interface MarketSnapshot {
  fetchedAt: string;
  pool: number;
  top: MarketProfile[];
  trends: { skill: string; count: number }[];
}

export interface Lane {
  id: string;
  label: string;
  query: string;
  /** The 3 shared skills the user picked, as the market listed them. */
  trends: string[];
  /** What the gig fetch asks for: the trends, lowercased. */
  queries: string[];
  /** Keyword weights for scoring: each trend 14, the lane's own query 10. */
  skills: Record<string, number>;
  pickedAt: string;
  market?: MarketSnapshot;
}

export interface ProfileV2 {
  version: 2;
  name: string;
  headline: string;
  profilePath?: string;
  lanes: Lane[];
  offLane: string[];
  budgetFloor: Floors;
  budgetBelow: Floors;
  fit: FitSettings;
}

export const TREND_SKILL_WEIGHT = 14;
export const LANE_QUERY_WEIGHT = 10;

export const DEFAULT_PROFILE: ProfileV2 = {
  version: 2,
  name: "",
  headline: "",
  lanes: [],
  offLane: [],
  budgetFloor: { hourlyUsd: 30, fixedUsd: 1500 },
  budgetBelow: { hourlyUsd: 15, fixedUsd: 300 },
  fit: DEFAULT_FIT,
};

export function profileFile(): string {
  return process.env.GIGOS_PROFILE ?? path.join(process.cwd(), "gigos.profile.json");
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function stringList(v: unknown, what: string): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new Error(`${what} must be a list of text`);
  return v.map((x) => x as string);
}

function weightMap(v: unknown, what: string): Record<string, number> {
  if (v === undefined) return {};
  if (!isRecord(v)) throw new Error(`${what} must map keywords to numbers`);
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v)) {
    if (typeof n !== "number" || !Number.isFinite(n)) throw new Error(`${what} must map keywords to numbers`);
    out[k] = n;
  }
  return out;
}

function floors(v: unknown, fallback: Floors, what: string): Floors {
  if (v === undefined) return { ...fallback };
  if (!isRecord(v)) throw new Error(`${what} must have hourlyUsd and fixedUsd`);
  const { hourlyUsd, fixedUsd } = v;
  for (const n of [hourlyUsd, fixedUsd]) {
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) throw new Error("Rates must be numbers of 0 or more");
  }
  return { hourlyUsd: hourlyUsd as number, fixedUsd: fixedUsd as number };
}

function text(v: unknown, what: string): string {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw new Error(`${what} must be text`);
  return v;
}

function validateLane(v: unknown, i: number): Lane {
  if (!isRecord(v)) throw new Error(`Lane ${i + 1} must be an object`);
  const id = text(v.id, `Lane ${i + 1} id`).trim();
  if (!id) throw new Error(`Lane ${i + 1} needs an id`);
  const lane: Lane = {
    id,
    label: text(v.label, `Lane ${id} label`) || id,
    query: text(v.query, `Lane ${id} query`),
    trends: stringList(v.trends, `Lane ${id} trends`),
    queries: stringList(v.queries, `Lane ${id} queries`),
    skills: weightMap(v.skills, `Lane ${id} skills`),
    pickedAt: text(v.pickedAt, `Lane ${id} pickedAt`) || new Date().toISOString(),
  };
  if (v.market !== undefined) {
    const m = v.market;
    if (!isRecord(m) || !Array.isArray(m.top) || !Array.isArray(m.trends)) {
      throw new Error(`Lane ${id} market must have top and trends`);
    }
    lane.market = {
      fetchedAt: text(m.fetchedAt, `Lane ${id} market fetchedAt`),
      pool: typeof m.pool === "number" ? m.pool : m.top.length,
      top: m.top as MarketProfile[],
      trends: m.trends as { skill: string; count: number }[],
    };
  }
  return lane;
}

/** Shape-checks a v2 profile (including its fit settings); throws an Error naming the problem. */
export function validateProfile(input: unknown): ProfileV2 {
  if (!isRecord(input)) throw new Error("Profile must be an object");
  if (input.version !== 2) throw new Error("Profile version must be 2");
  if (!Array.isArray(input.lanes)) throw new Error("Profile lanes must be a list");
  const p: ProfileV2 = {
    version: 2,
    name: text(input.name, "Profile name"),
    headline: text(input.headline, "Profile headline"),
    lanes: input.lanes.map(validateLane),
    offLane: stringList(input.offLane, "offLane"),
    budgetFloor: floors(input.budgetFloor, DEFAULT_PROFILE.budgetFloor, "budgetFloor"),
    budgetBelow: floors(input.budgetBelow, DEFAULT_PROFILE.budgetBelow, "budgetBelow"),
    fit: validateFit(input.fit ?? DEFAULT_FIT),
  };
  if (typeof input.profilePath === "string" && input.profilePath.trim()) p.profilePath = input.profilePath;
  const ids = new Set<string>();
  for (const lane of p.lanes) {
    if (ids.has(lane.id)) throw new Error(`Lane ${lane.id} appears twice`);
    ids.add(lane.id);
  }
  return p;
}

/** A v1 file (no `version`) becomes one lane, "My lane", with default fit settings. */
export function upgradeV1(raw: Record<string, unknown>): ProfileV2 {
  const skills = weightMap(raw.skills, "skills");
  const queries = Array.isArray(raw.queries) ? stringList(raw.queries, "queries") : Object.keys(skills).slice(0, 6);
  return validateProfile({
    version: 2,
    name: raw.name,
    headline: raw.headline,
    profilePath: raw.profilePath,
    lanes: [{ id: "my-lane", label: "My lane", query: "", trends: [], queries, skills, pickedAt: new Date().toISOString() }],
    offLane: raw.offLane,
    budgetFloor: raw.budgetFloor,
    budgetBelow: raw.budgetBelow,
    fit: DEFAULT_FIT,
  });
}

/**
 * Read the profile. Missing file → defaults (no lanes). A v1 file is
 * upgraded in memory. Invalid JSON throws an Error naming the file.
 */
export function readProfile(file: string = profileFile()): ProfileV2 {
  if (!existsSync(file)) return structuredClone(DEFAULT_PROFILE);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`Could not read ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!isRecord(raw)) throw new Error(`Could not read ${file}: not a JSON object`);
  return raw.version === undefined ? upgradeV1(raw) : validateProfile(raw);
}

/** Validate and write the profile (2-space JSON, trailing newline), creating the folder if needed. */
export function writeProfile(p: ProfileV2, file: string = profileFile()): void {
  const valid = validateProfile(p);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(valid, null, 2)}\n`);
}

/** The lane a setup pick produces: trends become queries (lowercased) and weighted skills. */
export function laneFromPick(def: LaneDef, trends: string[], now: Date = new Date()): Lane {
  const picked = trends.map((t) => t.trim()).filter(Boolean);
  const skills: Record<string, number> = {};
  for (const t of picked) skills[t.toLowerCase()] = TREND_SKILL_WEIGHT;
  const q = def.query.toLowerCase().trim();
  if (q && skills[q] === undefined) skills[q] = LANE_QUERY_WEIGHT;
  return {
    id: def.id,
    label: def.label,
    query: def.query,
    trends: picked,
    queries: picked.map((t) => t.toLowerCase()),
    skills,
    pickedAt: now.toISOString(),
  };
}

/** Replace the lane with the same id, else append. Returns a new profile. */
export function upsertLane(p: ProfileV2, lane: Lane): ProfileV2 {
  const i = p.lanes.findIndex((l) => l.id === lane.id);
  const lanes = i >= 0 ? p.lanes.map((l, j) => (j === i ? lane : l)) : [...p.lanes, lane];
  return { ...p, lanes };
}

/** Every lane's skills, the highest weight winning per keyword. */
export function mergedSkills(p: ProfileV2): Record<string, number> {
  const out: Record<string, number> = {};
  for (const lane of p.lanes) {
    for (const [k, w] of Object.entries(lane.skills)) out[k] = Math.max(out[k] ?? 0, w);
  }
  return out;
}

/** Every lane's queries in lane order, de-duplicated. */
export function mergedQueries(p: ProfileV2): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const lane of p.lanes) {
    for (const q of lane.queries) {
      if (!seen.has(q)) {
        seen.add(q);
        out.push(q);
      }
    }
  }
  return out;
}

/** Who signs proposals and where their résumé is (`~` expanded). */
export function bidder(p: ProfileV2): { name: string; profilePath: string | null } {
  const raw = p.profilePath?.trim();
  const profilePath = raw ? (raw.startsWith("~") ? path.join(process.env.HOME ?? "", raw.slice(1)) : raw) : null;
  return { name: p.name.trim() || "the freelancer", profilePath };
}
