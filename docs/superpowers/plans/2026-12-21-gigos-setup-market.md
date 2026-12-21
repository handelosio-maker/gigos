# GigOS Setup & Market Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A four-step setup (lane → top 10 earners + shared-skill trends → fit weights and cut-offs → rates) that writes a multi-lane `gigos.profile.json`, runs both as `npm run setup` (no server) and as a `/setup` page, and drives which gigs Discover fetches, how they are scored and how they are banded.

**Architecture:** One engine in `lib/` (lanes, fit scoring, profile v2, market ranking, lane buckets, live-gig fetch, DB side-effects of a profile change) with no `server-only` imports so `tsx` scripts and Next route handlers share it. Two thin doors on top: `scripts/setup.ts` and `app/setup` + `app/api/setup/*`. Band cut-offs reach client components through one React context provided by the root layout.

**Tech Stack:** Next.js 16.2 (app router), React 19, TypeScript 5, drizzle-orm + `@libsql/client` (SQLite), vitest 4, `tsx`, Node 20+ (`node:util` `parseArgs`, `node:readline/promises`). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-21-gigos-setup-market-design.md`

## Global Constraints

- Read `node_modules/next/dist/docs/` before writing any route, page or layout code (AGENTS.md).
- Nothing in `lib/lanes.ts`, `lib/fit.ts`, `lib/profile.ts`, `lib/market.ts`, `lib/buckets.ts`, `lib/live-gigs.ts`, `lib/profile-apply.ts` imports `server-only`, `@/lib/db` or anything from `app/` or `components/`.
- Weights are whole numbers ≥ 0, keys exactly `skills, budget, competition, engagement, platform`, defaults `50, 25, 10, 5, 10`. Cut-offs: `0 < stretch < strong ≤ 100`, defaults strong `75`, stretch `50`.
- Top 10 = profiles with `jobs >= 3`, ranked by `earningsScore` desc, ties by `jobs` desc. Trends = skills shared by those 10, count desc then name asc, top 12, lane's primary query word excluded.
- Fetch keeps **10 gigs per lane** with score ≥ 40. Off-lane penalty stays a flat −35. Scores clamp to 5..97.
- Keyword match is start-of-word: a match at index `i` requires `i === 0` or a non-word char at `i-1`; nothing is required after the keyword.
- `gigos.profile.json` stays gitignored; `GIGOS_PROFILE` overrides its path; `GIGOS_MARKET_FIXTURE` (path to a JSON array of `MarketProfile`) replaces the network in `fetchMarket`; `GIGOS_DEMO=1` makes `/setup` and `POST /api/setup/profile` read-only.
- Demo mode never reads or writes the real profile: `scripts/demo.sh` exports `GIGOS_PROFILE=$(pwd)/scripts/demo.profile.json` and `GIGOS_DEMO=1`.
- No person's name, résumé path, keyword or rate in code. When Phase B ends, `grep -rn "pranavpatil\|Pranav Patil\|webflow" lib app components scripts --include=*.ts --include=*.tsx` returns nothing, and `grep -rln "shopify" lib app components --include=*.ts --include=*.tsx` returns only `lib/lanes.ts` and files under `__tests__` (seed/demo data in `scripts/` and `lib/pitch/demo.ts` are fictional demo copy and may keep the word).
- Every phase gate: `npx tsc --noEmit` exit 0, `npx vitest run` green, plus the phase's real run below. Re-run `tsc` after the last file of the phase lands.
- Commit after every task; message in the imperative, ending with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## Review Focus

1. A directory profile with no `reputation`, `hourly_rate: null` or no `jobs` must rank as earnings 0 / jobs 0, never throw (Task 4 test `toMarketProfile tolerates missing fields`).
2. An "Other" lane typed as `Video Editing` must become id `other:video-editing`, query `video editing`, and be URL-encoded in the directory request (Task 1 test `otherLane slugs and lowercases`, Task 4 test `fetchDirectory encodes the query`).
3. A corrupt `gigos.profile.json` (invalid JSON) must fail with an error naming the file, not silently fall back to defaults (Task 3 test `readProfile reports a corrupt file`).
4. Trend or skill names with regex characters (`C++`, `UI/UX`, `Node.js`) must match literally in buckets and in keyword matching (Task 2 test `matchesKeyword escapes regex characters`, Task 5 test `buckets escape trend names`).
5. Invalid fit settings (all-zero weights, negative weight, `stretch >= strong`) must be rejected with the message the user can act on, in both doors (Task 2 test `validateFit rejects`, Task 8 test `setup rejects inverted cut-offs`, Task 13 returns 422).

---

## Phase A — Engine and the terminal door

Gate at the end of Task 10.

### Task 1: Lane list

**Files:**
- Create: `lib/lanes.ts`
- Test: `lib/__tests__/lanes.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface LaneDef { id: string; label: string; query: string; secondary: string[] }
  export const LANES: LaneDef[]            // 12 entries, ids below
  export function laneDef(id: string): LaneDef | undefined
  export function otherLane(query: string): LaneDef   // id `other:<slug>`, label = query as typed, query lowercased+trimmed, secondary []
  export function resolveLane(idOrOther: string): LaneDef | undefined  // laneDef(id) or, for "other:<text>", otherLane(text)
  ```
- Lane ids and (primary query; secondary): `web-dev` ("web development"; "javascript") · `shopify` ("shopify"; "ecommerce") · `wordpress` ("wordpress"; —) · `mobile` ("mobile app development"; "flutter") · `ai-automation` ("ai"; "automation") · `data` ("data analysis"; "python") · `design` ("graphic design"; "logo design") · `ui-ux` ("ui/ux design"; "figma") · `copywriting` ("copywriting"; "content writing") · `video` ("video editing"; "animation") · `marketing` ("digital marketing"; "seo") · `translation` ("translation"; —). Labels: Web development · Shopify / e-commerce · WordPress · Mobile apps · AI & automation · Data & analytics · Design & branding · UI/UX · Copywriting & content · Video & animation · Marketing & SEO · Translation.

- [ ] **Step 1: Write the failing tests**

```ts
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run lib/__tests__/lanes.test.ts`
Expected: FAIL, cannot find module `../lanes`.

- [ ] **Step 3: Implement `lib/lanes.ts`** with the exported names and data above. Slug: lowercase, non-alphanumerics → `-`, trimmed of leading/trailing `-`.

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run lib/__tests__/lanes.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/lanes.ts lib/__tests__/lanes.test.ts
git commit -m "Add the 12 curated lanes and the Other lane"
```

### Task 2: Fit settings and the brief scorer

**Files:**
- Create: `lib/fit.ts`
- Modify: `lib/constants.ts` (`deriveFitBand`, `fitBandFor` take optional cut-offs; nothing else yet)
- Test: `lib/__tests__/fit.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type FitWeightKey = "skills" | "budget" | "competition" | "engagement" | "platform";
  export type FitWeights = Record<FitWeightKey, number>;
  export interface FitCutoffs { strong: number; stretch: number }
  export interface FitSettings { weights: FitWeights; cutoffs: FitCutoffs }
  export const DEFAULT_WEIGHTS: FitWeights;    // 50 25 10 5 10
  export const DEFAULT_CUTOFFS: FitCutoffs;    // 75 50
  export const DEFAULT_FIT: FitSettings;
  export const FIT_WEIGHT_LABELS: Record<FitWeightKey, string>; // "skills match", "budget at or above your floor", "few bids so far", "ongoing work", "channel reputation"
  export function validateFit(input: unknown): FitSettings;   // throws Error with the messages below
  export function matchesKeyword(text: string, keyword: string): boolean;  // both lowercased by the caller; start-of-word rule
  export type BudgetFlag = "in_range" | "below" | "unknown";
  export function budgetFlagFor(rateType: "hourly" | "fixed", usdMax: number, floor: { hourlyUsd: number; fixedUsd: number }, below: { hourlyUsd: number; fixedUsd: number }): BudgetFlag;
  export interface BriefInput { title: string; text: string; budgetFlag: BudgetFlag; bids: number | null }
  export interface BriefScore { total: number; hits: string[]; reason: string }
  export function scoreBrief(input: BriefInput, p: { skills: Record<string, number>; offLane: string[]; weights: FitWeights }): BriefScore;
  export const ENGAGEMENT_RE: RegExp;  // move from lib/reco/score.ts: /retainer|ongoing|long[- ]term|monthly|part[- ]time|embedded/i
  ```
- `lib/constants.ts`: `deriveFitBand(score, cutoffs: FitCutoffs = DEFAULT_CUTOFFS)` and `fitBandFor(band, score, cutoffs = DEFAULT_CUTOFFS)`; `import { DEFAULT_CUTOFFS, type FitCutoffs } from "./fit"`. `lib/fit.ts` imports nothing from `constants.ts`.
- Validation messages (exact): `Weights must be whole numbers of 0 or more`, `At least one weight must be above 0`, `Stretch must be below Strong`, `Cut-offs must be between 1 and 100`.
- Scoring rule (the one algorithm the tests do not determine alone): `text = (title + " " + text).toLowerCase()`; `hits` = skill keys matching `text`, in key order; `skillsFrac = min(1, Σ skills[hit] / 40)`; `budgetFrac` = in_range `1`, unknown `0.2`, below `-0.6`; `compFrac` = bids null → key unused, `≤10 → 1`, `≤30 → 0.5`, else `0`; `engFrac` = `ENGAGEMENT_RE.test(title) ? 1 : 0`; `platform` unused here. `used` = sum of the weights of used keys; `total = round(100 · Σ(weight·frac) / used)`; if any `offLane` word matches the title: `total -= 35`; clamp 5..97. `reason` = `` `${hits.slice(0,4).join(", ") || "no stack match"} · ${budget words} · ${bids ?? "?"} bids so far` `` with budget words `budget in range` / `budget below range` / `budget borderline`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, budgetFlagFor, matchesKeyword, scoreBrief, validateFit } from "../fit";
import { deriveFitBand, fitBandFor } from "../constants";

const SKILLS = { shopify: 14, react: 12, "next.js": 14 };

describe("matchesKeyword", () => {
  it("matches at a word start only", () => {
    expect(matchesKeyword("send me an email", "ai")).toBe(false);
    expect(matchesKeyword("ai agent for support", "ai")).toBe(true);
    expect(matchesKeyword("reactjs developer", "react")).toBe(true);
    expect(matchesKeyword("closeout sale page", "seo")).toBe(false);
  });
  it("matchesKeyword escapes regex characters", () => {
    expect(matchesKeyword("node.js api build", "node.js")).toBe(true);
    expect(matchesKeyword("c++ developer", "c++")).toBe(true);
    expect(matchesKeyword("nodexjs api", "node.js")).toBe(false);
  });
});

describe("scoreBrief", () => {
  it("scores a strong in-range brief with default weights", () => {
    const r = scoreBrief({ title: "Shopify store rebuild with Next.js", text: "", budgetFlag: "in_range", bids: 4 }, { skills: SKILLS, offLane: [], weights: DEFAULT_WEIGHTS });
    expect(r.hits).toEqual(["shopify", "next.js"]);
    expect(r.total).toBe(78); // (35+25+10)/90
    expect(r.reason).toBe("shopify, next.js · budget in range · 4 bids so far");
  });
  it("drops the competition weight when bids are unknown", () => {
    const r = scoreBrief({ title: "Shopify store rebuild with Next.js", text: "", budgetFlag: "in_range", bids: null }, { skills: SKILLS, offLane: [], weights: DEFAULT_WEIGHTS });
    expect(r.total).toBe(75); // (35+25)/80
  });
  it("penalises off-lane and below-budget briefs to the floor", () => {
    const r = scoreBrief({ title: "Logo design", text: "", budgetFlag: "below", bids: 50 }, { skills: SKILLS, offLane: ["logo"], weights: DEFAULT_WEIGHTS });
    expect(r.total).toBe(5);
  });
  it("follows the user's weights", () => {
    const r = scoreBrief({ title: "shopify react next.js", text: "", budgetFlag: "below", bids: 90 }, { skills: SKILLS, offLane: [], weights: { skills: 100, budget: 0, competition: 0, engagement: 0, platform: 0 } });
    expect(r.total).toBe(97);
  });
});

describe("budgetFlagFor", () => {
  const floor = { hourlyUsd: 30, fixedUsd: 1500 }, below = { hourlyUsd: 15, fixedUsd: 300 };
  it("classifies hourly and fixed against the floors", () => {
    expect(budgetFlagFor("hourly", 35, floor, below)).toBe("in_range");
    expect(budgetFlagFor("hourly", 10, floor, below)).toBe("below");
    expect(budgetFlagFor("fixed", 800, floor, below)).toBe("unknown");
  });
});

describe("validateFit", () => {
  it("accepts defaults and rejects bad input", () => {
    expect(validateFit({ weights: DEFAULT_WEIGHTS, cutoffs: { strong: 75, stretch: 50 } }).cutoffs.strong).toBe(75);
    expect(() => validateFit({ weights: { ...DEFAULT_WEIGHTS, skills: -1 }, cutoffs: { strong: 75, stretch: 50 } })).toThrow("Weights must be whole numbers of 0 or more");
    expect(() => validateFit({ weights: { skills: 0, budget: 0, competition: 0, engagement: 0, platform: 0 }, cutoffs: { strong: 75, stretch: 50 } })).toThrow("At least one weight must be above 0");
    expect(() => validateFit({ weights: DEFAULT_WEIGHTS, cutoffs: { strong: 50, stretch: 75 } })).toThrow("Stretch must be below Strong");
    expect(() => validateFit({ weights: DEFAULT_WEIGHTS, cutoffs: { strong: 101, stretch: 50 } })).toThrow("Cut-offs must be between 1 and 100");
  });
});

describe("bands with cut-offs", () => {
  it("uses the given cut-offs and keeps the defaults", () => {
    expect(deriveFitBand(74)).toBe("stretch");
    expect(deriveFitBand(74, { strong: 70, stretch: 40 })).toBe("strong");
    expect(deriveFitBand(null)).toBeNull();
    expect(fitBandFor(null, 45, { strong: 70, stretch: 40 })).toBe("stretch");
    expect(fitBandFor("skip", 99)).toBe("skip");
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run lib/__tests__/fit.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement `lib/fit.ts`** per the interfaces; change the two functions in `lib/constants.ts`; delete `ENGAGEMENT_RE` from `lib/reco/score.ts` and import it from `@/lib/fit`.
- [ ] **Step 4: Run** — `npx vitest run lib/__tests__/fit.test.ts lib/__tests__/constants.test.ts` → PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/fit.ts lib/constants.ts lib/reco/score.ts lib/__tests__/fit.test.ts && git commit -m "Add fit settings, start-of-word keyword matching and the shared brief scorer"`

### Task 3: Profile v2

**Files:**
- Create: `lib/profile.ts`
- Modify: `gigos.profile.example.json` (v2 shape, one example lane `shopify` with trends `["WordPress", "Website Design", "eCommerce"]`, no `market`), `lib/pitch/generate.ts` (use `readProfile` + `bidder`)
- Test: `lib/__tests__/profile.test.ts`

**Interfaces:**
- Consumes: `LaneDef` (Task 1), `FitSettings`, `DEFAULT_FIT`, `validateFit` (Task 2).
- Produces:
  ```ts
  export interface MarketProfile { name: string; username: string; url: string; rate: number | null; rating: number | null; jobs: number; country: string | null; earningsScore: number; skills: string[] }
  export interface MarketSnapshot { fetchedAt: string; pool: number; top: MarketProfile[]; trends: { skill: string; count: number }[] }
  export interface Lane { id: string; label: string; query: string; trends: string[]; queries: string[]; skills: Record<string, number>; pickedAt: string; market?: MarketSnapshot }
  export interface Floors { hourlyUsd: number; fixedUsd: number }
  export interface ProfileV2 { version: 2; name: string; headline: string; profilePath?: string; lanes: Lane[]; offLane: string[]; budgetFloor: Floors; budgetBelow: Floors; fit: FitSettings }
  export const DEFAULT_PROFILE: ProfileV2;   // name "", headline "", lanes [], offLane [], floors 30/1500 and 15/300, DEFAULT_FIT
  export function profileFile(): string;      // process.env.GIGOS_PROFILE ?? path.join(process.cwd(), "gigos.profile.json")
  export function upgradeV1(raw: Record<string, unknown>): ProfileV2;  // one lane { id: "my-lane", label: "My lane", query: "", trends: [], queries: raw.queries ?? first 6 skill keys, skills: raw.skills ?? {} }
  export function validateProfile(input: unknown): ProfileV2;         // shape + validateFit; throws Error
  export function readProfile(file?: string): ProfileV2;   // missing → DEFAULT_PROFILE; v1 (no `version`) → upgradeV1; v2 → validateProfile; invalid JSON → throw Error(`Could not read ${file}: ${message}`)
  export function writeProfile(p: ProfileV2, file?: string): void;     // validateProfile, mkdir -p, JSON 2-space + trailing newline
  export function laneFromPick(def: LaneDef, trends: string[], now?: Date): Lane;  // queries = trends lowercased; skills = each trend (lowercased) 14, def.query 10 (not overwriting a trend)
  export function upsertLane(p: ProfileV2, lane: Lane): ProfileV2;    // replace by id, else append; returns a new object
  export function mergedSkills(p: ProfileV2): Record<string, number>;  // max weight per key across lanes
  export function mergedQueries(p: ProfileV2): string[];               // lane order, de-duplicated
  export function bidder(p: ProfileV2): { name: string; profilePath: string | null };  // name.trim() || "the freelancer"; "~" expanded with HOME
  ```
- `lib/pitch/generate.ts`: `loadBidderProfile()` becomes `const p = readProfile(); const b = bidder(p); const profilePath = process.env.PITCH_BASE_PROFILE ?? process.env.KIT_BASE_RESUME ?? b.profilePath;` and the same error text when null.

- [ ] **Step 1: Write the failing tests**

```ts
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { laneDef } from "../lanes";
import { DEFAULT_WEIGHTS } from "../fit";
import { laneFromPick, mergedQueries, mergedSkills, readProfile, upgradeV1, upsertLane, writeProfile, DEFAULT_PROFILE } from "../profile";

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
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run lib/__tests__/profile.test.ts` → FAIL.
- [ ] **Step 3: Implement `lib/profile.ts`**, rewrite `gigos.profile.example.json` as v2, and switch `lib/pitch/generate.ts` to `readProfile`/`bidder` (delete its local `loadBidderProfile` JSON parsing).
- [ ] **Step 4: Run** — `npx vitest run lib/__tests__/profile.test.ts` → PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/profile.ts lib/pitch/generate.ts gigos.profile.example.json lib/__tests__/profile.test.ts && git commit -m "Add profile v2 with lanes; proposal writer reads it"`

### Task 4: Market: top 10 earners and trends

**Files:**
- Create: `lib/market.ts`, `lib/__tests__/fixtures/market-shopify.json`
- Test: `lib/__tests__/market.test.ts`

**Interfaces:**
- Consumes: `LaneDef` (Task 1), `MarketProfile`, `MarketSnapshot` (Task 3).
- Produces:
  ```ts
  export interface DirectoryUser { id: number; username: string; display_name?: string; hourly_rate?: number | null; location?: { country?: { name?: string } }; jobs?: { name: string }[]; reputation?: { earnings_score?: number; entire_history?: { overall?: number; complete?: number } } }
  export function toMarketProfile(u: DirectoryUser): MarketProfile;   // url `https://www.freelancer.com/u/${username}`; missing fields → rate null, rating null, jobs 0, earningsScore 0, skills []
  export function rankMarket(profiles: MarketProfile[], minJobs = 3, take = 10): MarketProfile[];
  export function extractTrends(top: MarketProfile[], exclude: string[], take = 12): { skill: string; count: number }[];  // exclude compared case-insensitively
  export class MarketUnavailableError extends Error {}
  export function fetchDirectory(query: string, offset: number, fetchImpl: typeof fetch = fetch): Promise<MarketProfile[]>;  // GET …/users/directory/?query=<encoded>&limit=100&offset=<n>&compact=true&reputation=true&jobs=true&sort_field=rating&sort_order=desc, 20 s timeout; non-2xx or network error → MarketUnavailableError
  export function fetchMarket(lane: LaneDef, opts?: { fetchImpl?: typeof fetch; maxPool?: number; now?: Date }): Promise<MarketSnapshot>;
  ```
- `fetchMarket` order: if `process.env.GIGOS_MARKET_FIXTURE` is set, the pool is that file's `MarketProfile[]` (no network). Else page 1 of `lane.query`; while fewer than 10 qualify and pool < `maxPool` (default 300): offset 100 of the primary, then page 1 of each `secondary`. `pool` = profiles read. Trends exclude `lane.query` and `lane.secondary`.

- [ ] **Step 1: Record the fixture** (one-off; keep the script out of the repo)

Run from the repo root:
```bash
node -e '
const q="shopify";const url=`https://www.freelancer.com/api/users/0.1/users/directory/?query=${q}&limit=100&compact=true&reputation=true&jobs=true&sort_field=rating&sort_order=desc`;
fetch(url).then(r=>r.json()).then(d=>{const out=d.result.users.map(u=>({name:u.display_name||u.username,username:u.username,url:`https://www.freelancer.com/u/${u.username}`,rate:u.hourly_rate??null,rating:u.reputation?.entire_history?.overall??null,jobs:u.reputation?.entire_history?.complete??0,country:u.location?.country?.name??null,earningsScore:u.reputation?.earnings_score??0,skills:(u.jobs||[]).map(j=>j.name)}));require("fs").mkdirSync("lib/__tests__/fixtures",{recursive:true});require("fs").writeFileSync("lib/__tests__/fixtures/market-shopify.json",JSON.stringify(out,null,1));console.log(out.length,"profiles,",out.filter(p=>p.jobs>=3).length,"with 3+ jobs")})'
```
Expected: `100 profiles, N with 3+ jobs` with N ≥ 10 (39 on 2026-12-21). If N < 10, re-run; the pool changes daily.

- [ ] **Step 2: Write the failing tests**

```ts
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
```

- [ ] **Step 3: Run to verify it fails** — `npx vitest run lib/__tests__/market.test.ts` → FAIL.
- [ ] **Step 4: Implement `lib/market.ts`.**
- [ ] **Step 5: Run** — PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 6: Commit** — `git add lib/market.ts lib/__tests__/market.test.ts lib/__tests__/fixtures/market-shopify.json && git commit -m "Add the market: top 10 earners by earnings score and their shared skills"`

### Task 5: Lane buckets replace the hard-coded gig buckets

**Files:**
- Create: `lib/buckets.ts`
- Modify: `lib/constants.ts` (delete `GIG_BUCKETS`, `gigBucket`, `SEARCH_QUERIES`, `SCOUT_SCORING_PROMPT`), `lib/reco/profile.ts`, `lib/reco/score.ts`, `lib/analysis/rejections.ts`, `app/triage/page.tsx`, `app/analytics/page.tsx`, `app/api/rejection-narrative/route.ts`, and any test under `lib/**/__tests__` that calls these (pass `DEFAULT_BUCKETS_FOR_TESTS` built from a two-lane profile, or `gigBucketsFor(DEFAULT_PROFILE)`).
- Test: `lib/__tests__/buckets.test.ts`

**Interfaces:**
- Consumes: `ProfileV2`, `Lane`, `mergedSkills` (Task 3), `FitWeights` (Task 2).
- Produces:
  ```ts
  export interface GigBucket { key: string; label: string; match: RegExp }
  export function gigBucketsFor(p: ProfileV2): GigBucket[];   // one per lane (key = lane.id, label = lane.label) in lane order; terms = lane.trends ∪ lane.query ∪ (trends empty ? top 8 lane skills by weight : []), each regex-escaped, joined by |, flags "i"; a lane with no terms matches nothing; plus { key: "other", label: "Other", match: /$^/ } last
  export function bucketOf(title: string, buckets: GigBucket[]): { key: string; label: string };  // first match, else other
  ```
- Signature changes: `buildAffinityProfile(apps: Gig[], buckets: GigBucket[])`; `scoreScoutJob(job, profile, excludeBuckets: string[], opts: { weights: FitWeights; buckets: GigBucket[] })`; `analyzeRejections(apps: Gig[], buckets: GigBucket[])`. `highRejectRoleBuckets` unchanged.
- `scoreScoutJob` point mapping (replaces `RECO_WEIGHTS`): `bucketPts = w.skills·0.7·share`, `keywordPts = w.skills·0.3·min(matched,3)/3`, `budgetPts = w.budget·{in_range 1, above 1, unknown .5, below .15, none 1, bonus .9, de_en .3, native 0}`, `platformPts = w.platform·PLATFORM_POINTS[p]/10` (unknown platform `.5`, no platform `0`), `engagementPts = w.engagement or 0`, `fitPts = 15·clampedFit/100`; `score = round(100·Σ / (w.skills + w.budget + w.platform + w.engagement + 15))`. With default weights this reproduces today's numbers exactly, so existing reco tests must still pass once given `opts` with `DEFAULT_WEIGHTS`. The "why" thresholds become `bucketPts ≥ w.skills·0.35`, `budgetPts ≥ w.budget`, `platformPts ≥ w.platform·0.8`.
- Callers build buckets once per request: `const profile = readProfile(); const buckets = gigBucketsFor(profile);` in the three server call sites, and pass `{ weights: profile.fit.weights, buckets }` to `scoreScoutJob`.

- [ ] **Step 1: Write the failing tests**

```ts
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
  it("a v1 profile yields one bucket from its skills", () => {
    const v1 = upgradeV1({ skills: { react: 12, shopify: 14 }, queries: ["react"] });
    expect(gigBucketsFor(v1).map((b) => b.key)).toEqual(["my-lane", "other"]);
    expect(bucketOf("Shopify theme", gigBucketsFor(v1)).label).toBe("My lane");
  });
  it("no lanes means only Other", () => {
    expect(gigBucketsFor(DEFAULT_PROFILE)).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement `lib/buckets.ts`; thread `buckets`/`weights` through reco, analysis and the three server call sites; delete the four constants.** Fix the existing reco/rejection tests by passing buckets and `{ weights: DEFAULT_WEIGHTS, buckets }`.
- [ ] **Step 4: Run** — `npx vitest run` all green; `npx tsc --noEmit` → 0; `grep -rn "GIG_BUCKETS\|gigBucket(\|SCOUT_SCORING_PROMPT\|SEARCH_QUERIES\|RECO_WEIGHTS" lib app components` → no output.
- [ ] **Step 5: Commit** — `git commit -am "Lanes replace the hard-coded gig buckets; reco reads the profile's weights"` (after `git add lib/buckets.ts lib/__tests__/buckets.test.ts`)

### Task 6: Live-gig fetch as a library, 10 per lane

**Files:**
- Create: `lib/live-gigs.ts`
- Modify: `scripts/fetch-live-gigs.ts` (thin CLI), `scripts/demo.sh` (`export GIGOS_DEMO=1 GIGOS_PROFILE="$(pwd)/scripts/demo.profile.json"` before the fetch line; `scripts/demo.profile.json` arrives in Task 9, so until then the demo falls back as `readProfile` of a missing file → `DEFAULT_PROFILE` with no lanes → fetch reports "no lanes")
- Test: `lib/__tests__/live-gigs.test.ts`

**Interfaces:**
- Consumes: `ProfileV2`, `mergedSkills` (Task 3), `scoreBrief`, `budgetFlagFor` (Task 2), `@libsql/client` `Client`.
- Produces:
  ```ts
  export interface LaneFetchResult { laneId: string; label: string; fetched: number; kept: number; added: number }
  export interface LiveGigsResult { lanes: LaneFetchResult[]; skipped?: string }   // skipped = human reason when the API was unreachable
  export function fetchLiveGigs(opts: { client: Client; profile: ProfileV2; perLane?: number; minScore?: number; replaceSeeded?: boolean; fetchImpl?: typeof fetch; now?: Date }): Promise<LiveGigsResult>;
  ```
- Behaviour (today's script, per lane): for each lane, query each of `lane.queries` (limit 20, `full_description=true&job_details=true`), de-duplicate by project id across the lane, score with `scoreBrief({ title, text: skills + description, budgetFlag: budgetFlagFor(type, usdMax, floors), bids }, { skills: mergedSkills(profile), offLane: profile.offLane, weights: profile.fit.weights })`, keep `score ≥ minScore (40)`, best `perLane (10)`, `INSERT OR IGNORE` into `scout_gigs` exactly as today (`platform 'freelancer'`, `client = "<lead skill> client · <budget text>"`, `reason = "Live on Freelancer.com · " + score.reason`, `budget_flag`, `brief_text`). Across lanes, a project already written by an earlier lane is skipped (same `url`). `replaceSeeded` = today's two cleanup statements, run once if anything was kept. API error on the first request → `{ lanes: [], skipped: message }`; later errors end that lane with what it has.
- `scripts/fetch-live-gigs.ts` keeps: `--real` safety check, `DATABASE_URL` resolution, `createClient`, `readProfile()`, calls `fetchLiveGigs({ client, profile, replaceSeeded: !REAL })`, prints one line per lane `"<label>: <fetched> fetched, <kept> kept, <added> new"` or the `skipped` line, exit 0 always.

- [ ] **Step 1: Write the failing test**

```ts
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { laneDef } from "../lanes";
import { DEFAULT_PROFILE, laneFromPick, upsertLane } from "../profile";
import { fetchLiveGigs } from "../live-gigs";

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
  it("reports skipped when the API is down and writes nothing", async () => {
    const client = await memDb();
    const p = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["A", "B", "C"]));
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    const r = await fetchLiveGigs({ client, profile: p, fetchImpl: down });
    expect(r.lanes).toEqual([]);
    expect(r.skipped).toContain("fetch failed");
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement `lib/live-gigs.ts`; reduce `scripts/fetch-live-gigs.ts` to the CLI described; edit `scripts/demo.sh`.**
- [ ] **Step 4: Run** — `npx vitest run lib/__tests__/live-gigs.test.ts` → PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/live-gigs.ts scripts/fetch-live-gigs.ts scripts/demo.sh lib/__tests__/live-gigs.test.ts && git commit -m "Live-gig fetch moves into lib and keeps 10 per lane"`

### Task 7: Applying a profile change to the database

**Files:**
- Create: `lib/profile-apply.ts`
- Test: `lib/__tests__/profile-apply.test.ts`

**Interfaces:**
- Consumes: `ProfileV2`, `mergedSkills` (Task 3), `scoreBrief` (Task 2), `Client`.
- Produces:
  ```ts
  export function fitChanged(prev: ProfileV2 | null, next: ProfileV2): { rescore: boolean; reband: boolean };  // rescore when weights, mergedSkills, offLane, budgetFloor or budgetBelow differ (deep-equal); reband when cutoffs differ; prev null → both false
  export function rebandGigs(client: Client, cutoffs: FitCutoffs): Promise<number>;   // UPDATE gigs SET fit_band = CASE WHEN fit_score >= :strong THEN 'strong' WHEN fit_score >= :stretch THEN 'stretch' ELSE 'skip' END WHERE fit_score IS NOT NULL; returns rowsAffected
  export function rescoreScoutGigs(client: Client, profile: ProfileV2): Promise<number>;  // rows with status='new' and brief_text not null: score = scoreBrief({ title, text: brief_text, budgetFlag: budget_flag in (in_range|below) ? it : "unknown", bids: /(\d+) bids so far/ in reason → number, else null }); UPDATE score and reason ("Live on Freelancer.com · " + reason when platform='freelancer', else reason); returns count updated
  export function applyProfileToDb(client: Client, prev: ProfileV2 | null, next: ProfileV2): Promise<{ rebanded: number; rescored: number }>;
  ```

- [ ] **Step 1: Write the failing tests**

```ts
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

describe("applyProfileToDb", () => {
  it("fitChanged detects what changed", () => {
    expect(fitChanged(null, P)).toEqual({ rescore: false, reband: false });
    expect(fitChanged(P, { ...P, fit: { ...P.fit, cutoffs: { strong: 70, stretch: 40 } } })).toEqual({ rescore: false, reband: true });
    expect(fitChanged(P, { ...P, offLane: ["logo"] })).toEqual({ rescore: true, reband: false });
  });
  it("re-bands gigs with a score and re-scores open scout gigs", async () => {
    const client = await memDb();
    await client.execute("insert into gigs (id, client, gig_title, fit_score, fit_band, status) values ('g1','c','t',80,'strong','to_bid'),('g2','c','t',60,'stretch','to_bid'),('g3','c','t',40,'skip','to_bid'),('g4','c','t',null,null,'to_bid')");
    await client.execute("insert into scout_gigs (id, platform, title, url, score, reason, budget_flag, status, brief_text) values ('s1','freelancer','WordPress theme fix','u1',50,'Live on Freelancer.com · x · budget in range · 4 bids so far','in_range','new','Fix our WordPress theme'),('s2','freelancer','Old','u2',50,'r','in_range','dismissed','x')");
    const next = { ...P, fit: { weights: { ...DEFAULT_WEIGHTS, skills: 80 }, cutoffs: { strong: 70, stretch: 45 } } };
    const r = await applyProfileToDb(client, P, next);
    expect(r).toEqual({ rebanded: 3, rescored: 1 });
    const bands = (await client.execute("select id, fit_band from gigs order by id")).rows.map((x) => x.fit_band);
    expect(bands).toEqual(["strong", "stretch", "skip", null]);
    const expected = scoreBrief({ title: "WordPress theme fix", text: "Fix our WordPress theme", budgetFlag: "in_range", bids: 4 }, { skills: mergedSkills(next), offLane: next.offLane, weights: next.fit.weights }).total;
    const rows = (await client.execute("select id, score from scout_gigs order by id")).rows;
    expect(rows).toEqual([{ id: "s1", score: expected }, { id: "s2", score: 50 }]);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement `lib/profile-apply.ts`.**
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/profile-apply.ts lib/__tests__/profile-apply.test.ts && git commit -m "Re-band gigs and re-score open briefs when fit settings change"`

### Task 8: The terminal door: `npm run setup`

**Files:**
- Create: `scripts/setup.ts`
- Modify: `package.json` (`"setup": "tsx scripts/setup.ts"`), `scripts/install.sh` (closing block: step 1 becomes `npm run setup` and says it asks four questions; remove "Edit gigos.profile.json")
- Test: `lib/__tests__/setup-cli.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–7.
- CLI contract:
  - Options (`node:util` `parseArgs`, `strict: true`): `--lane <id|other:text>`, `--trends <a,b,c>`, `--weights <k=v,…>`, `--cutoffs <strong,stretch>`, `--floor <hourly,fixed>`, `--off-lane <a,b>`, `--answers <file.json>` (same keys: `lane, trends, weights, cutoffs, floor, offLane`), `--yes`, `--add`, `--market <lane>`, `--json`, `--refresh-market`, `--profile <file>` (overrides `GIGOS_PROFILE`).
  - `--market <lane>`: fetch, print table + trends (or JSON `{ lane, snapshot }` with `--json`), write nothing, exit 0; exit 2 on `MarketUnavailableError`.
  - `--refresh-market`: re-fetch every lane's snapshot, write, exit 0.
  - Otherwise the four steps. With `--yes`: no prompts; `--lane` required (exit 1 `A lane is required: --lane <id>`), `--trends` required when the market is unavailable (exit 2 `Couldn't reach Freelancer.com; pass --trends a,b,c`); missing fit/rates keep the current profile's values (or defaults on first run) and are printed as `kept`. Exactly 3 distinct trends (exit 1 `Pick exactly 3 trends`); each may be a name from the market list or typed by the user (a typed one is kept as typed). Validation errors print the `validateFit`/`validateProfile` message and exit 1.
  - Without `--add`, `lanes = [lane]`; with `--add`, `upsertLane`. Interactive: after saving, `Add another lane? (y/N)`; `y` loops with add.
  - After writing: `applyProfileToDb(client, prev, next)` against `TURSO_DATABASE_URL ?? DATABASE_URL ?? file:<cwd>/gigos.db` (same resolution as `scripts/migrate.ts`; if the file does not exist, skip with `(no database yet)`), then print `Saved <file> · lane "<label>" with <t1>, <t2>, <t3>.` and `Next: npx tsx scripts/fetch-live-gigs.ts --real · or open Discover.`
  - Interactive prompts use `node:readline/promises`; the copy and order are the design's terminal sketch; numbers for lanes and trends, comma-separated for picks, Enter keeps a default shown in brackets.
  - Table columns: `#  name  rate  rating  jobs  country  profile`, name cut to 22 chars, rate `$20/h` or `—`.

- [ ] **Step 1: Write the failing tests** (spawns the CLI; ~2 s each)

```ts
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FIXTURE = path.join(process.cwd(), "lib/__tests__/fixtures/market-shopify.json");
function run(args: string[], env: Record<string, string>) {
  return spawnSync("npx", ["tsx", "scripts/setup.ts", ...args], { encoding: "utf8", env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...env } });
}
function fresh() {
  const dir = mkdtempSync(path.join(tmpdir(), "gigos-setup-"));
  execFileSync("npx", ["tsx", "scripts/migrate.ts"], { env: { ...process.env, DATABASE_URL: `file:${dir}/demo.db` } });
  return { dir, env: { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/demo.db` } };
}

describe("npm run setup (non-interactive)", () => {
  it("writes a v2 profile with the picked trends and the market snapshot", () => {
    const { dir, env } = fresh();
    const r = run(["--lane", "shopify", "--trends", "WordPress,Website Design,eCommerce", "--floor", "40,2000", "--yes"], env);
    expect(r.status, r.stderr).toBe(0);
    const p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.version).toBe(2);
    expect(p.lanes[0]).toMatchObject({ id: "shopify", trends: ["WordPress", "Website Design", "eCommerce"], queries: ["wordpress", "website design", "ecommerce"] });
    expect(p.lanes[0].market.top).toHaveLength(10);
    expect(p.budgetFloor).toEqual({ hourlyUsd: 40, fixedUsd: 2000 });
    expect(r.stdout).toContain('Saved');
  });
  it("--add appends a second lane; without it the lane list is replaced", () => {
    const { dir, env } = fresh();
    run(["--lane", "shopify", "--trends", "A,B,C", "--yes"], env);
    run(["--lane", "other:3D Printing", "--trends", "D,E,F", "--yes", "--add"], env);
    let p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.lanes.map((l: { id: string }) => l.id)).toEqual(["shopify", "other:3d-printing"]);
    run(["--lane", "wordpress", "--trends", "G,H,I", "--yes"], env);
    p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.lanes.map((l: { id: string }) => l.id)).toEqual(["wordpress"]);
  });
  it("setup rejects inverted cut-offs", () => {
    const { env } = fresh();
    const r = run(["--lane", "shopify", "--trends", "A,B,C", "--cutoffs", "50,75", "--yes"], env);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Stretch must be below Strong");
  });
  it("--market prints JSON and writes nothing", () => {
    const { dir, env } = fresh();
    const r = run(["--market", "shopify", "--json"], env);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.snapshot.top).toHaveLength(10);
    expect(() => readFileSync(`${dir}/profile.json`)).toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run lib/__tests__/setup-cli.test.ts` → FAIL (script missing).
- [ ] **Step 3: Implement `scripts/setup.ts`, the package script and the installer's closing text.**
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0; then by hand: `GIGOS_PROFILE=/tmp/gigos-try.json GIGOS_MARKET_FIXTURE=lib/__tests__/fixtures/market-shopify.json npm run setup` and walk the four prompts once; the printed table has 10 rows.
- [ ] **Step 5: Commit** — `git add scripts/setup.ts package.json scripts/install.sh lib/__tests__/setup-cli.test.ts && git commit -m "Add npm run setup: lane, top 10 earners, 3 trends, fit criteria, rates"`

### Task 9: Demo profile with a recorded market

**Files:**
- Create: `scripts/demo.profile.json`
- Modify: none (`scripts/demo.sh` already points at it from Task 6)

- [ ] **Step 1: Generate it from the fixture**

```bash
GIGOS_PROFILE=scripts/demo.profile.json GIGOS_MARKET_FIXTURE=lib/__tests__/fixtures/market-shopify.json DATABASE_URL=file:/tmp/gigos-demo-gen.db npx tsx scripts/migrate.ts && GIGOS_PROFILE=scripts/demo.profile.json GIGOS_MARKET_FIXTURE=lib/__tests__/fixtures/market-shopify.json DATABASE_URL=file:/tmp/gigos-demo-gen.db npm run setup -- --lane shopify --trends "WordPress,Website Design,eCommerce" --yes
```
Then set `"name": "Demo Freelancer"`, `"headline": "Shopify & web builds"` in the file by hand. If any of the three trends is not in the fixture's trend list, use the fixture's top three instead and note it in the commit message.

- [ ] **Step 2: Verify** — `node -e 'const p=require("./scripts/demo.profile.json");console.log(p.lanes.length,p.lanes[0].market.top.length,p.lanes[0].trends)'` → `1 10 [ ... three ... ]`; `grep -c pranav scripts/demo.profile.json` → `0`.
- [ ] **Step 3: Commit** — `git add scripts/demo.profile.json && git commit -m "Demo runs on a fixed Shopify profile with a recorded market"`

### Task 10: Phase A gate

- [ ] `npx tsc --noEmit` → 0 · `npx vitest run` → all green.
- [ ] Real run on a throwaway DB: `D=$(mktemp -d) && DATABASE_URL=file:$D/demo.db npx tsx scripts/migrate.ts && GIGOS_PROFILE=$D/p.json DATABASE_URL=file:$D/demo.db npm run setup -- --lane copywriting --trends "Copywriting,Article Writing,Content Writing" --yes && GIGOS_PROFILE=$D/p.json DATABASE_URL=file:$D/demo.db npx tsx scripts/fetch-live-gigs.ts && sqlite3 $D/demo.db "select count(*) from scout_gigs"` → the setup fetched a live market (no fixture), the fetch printed `Copywriting & content: N fetched, K kept, K new` and the count equals K (0 is acceptable only if the fetch printed `skipped`).
- [ ] `npm run demo:seed` completes and prints the Shopify lane's line; `gigos.profile.json` checksum unchanged before/after (`shasum gigos.profile.json`).
- [ ] Add EVOLUTION.md entries for anything that went wrong in Phase A (or "no failures"), commit `docs: Phase A gate`.

## Phase B — Scoring and bands inside the app

Gate at the end of Task 12.

### Task 11: Cut-offs reach every band in the UI

**Files:**
- Create: `lib/fit-context.tsx`
- Modify: `app/layout.tsx`, `components/chips.tsx` (`FitChip`), `components/job-board.tsx` (`FIT_FILTERS`, `bandFor`), `components/board.tsx` (`matches`), `lib/actions.ts` (three `deriveFitBand` calls)
- Test: `lib/__tests__/fit-context.test.tsx` is not needed; the behaviour is covered by Task 2's band tests plus the Phase B smoke below.

**Interfaces:**
- Produces:
  ```tsx
  "use client";
  export function FitCutoffsProvider({ cutoffs, children }: { cutoffs: FitCutoffs; children: React.ReactNode }): JSX.Element;
  export function useFitCutoffs(): FitCutoffs;   // DEFAULT_CUTOFFS outside a provider
  ```
- `app/layout.tsx`: `const profile = readProfile();` next to `getNavCounts()`; wrap `<AppShell>` in `<FitCutoffsProvider cutoffs={profile.fit.cutoffs}>`.
- `FitChip`: `const cutoffs = useFitCutoffs(); const resolved = fitBandFor(band, score, cutoffs);`. `job-board.tsx`: `FIT_FILTERS` built inside the component from `useFitCutoffs()` (`strong.min = cutoffs.strong`, `stretch.min = cutoffs.stretch`); `bandFor(score, cutoffs)`. `board.tsx`: `matches(a, f, cutoffs)`.
- `lib/actions.ts`: `const { cutoffs } = readProfile().fit;` at the top of `createApplication`, `updateApplication` and the field patch; pass to `deriveFitBand`.

- [ ] **Step 1: Implement** the provider, the layout wrap and the four call sites. `FitChip` also renders `data-fit-band={resolved ?? "none"}` on its root span (the Phase B smoke greps it).
- [ ] **Step 2: Verify** — `npx tsc --noEmit` → 0; `grep -rn "deriveFitBand(\|fitBandFor(" components app lib --include=*.tsx --include=*.ts | grep -v "cutoffs\|constants.ts\|fit.test"` → no output (every call passes cut-offs).
- [ ] **Step 3: Commit** — `git commit -am "Band cut-offs come from the profile everywhere a band is shown or stored"` (after `git add lib/fit-context.tsx`)

### Task 12: Phase B gate

- [ ] `npx tsc --noEmit` → 0 · `npx vitest run` → green.
- [ ] Smoke on the demo server: `npm run demo` (background, :3314), then `curl -s localhost:3314/triage | grep -c 'data-fit-band'`. For this to be checkable, `FitChip` renders `data-fit-band="<band>"` on its span (add it in Task 11). Expected: ≥ 1.
- [ ] Cut-off change is visible: in a copy of the demo profile set `cutoffs: { strong: 90, stretch: 80 }`, restart the demo with `GIGOS_PROFILE` pointing at the copy, `curl -s localhost:3314/triage | grep -o 'data-fit-band="[a-z]*"' | sort | uniq -c` shows fewer `strong` than before. Restore.
- [ ] The two greps from Global Constraints come back as stated there.
- [ ] EVOLUTION entries; commit `docs: Phase B gate`.

## Phase C — The app door

Gate at the end of Task 16.

### Task 13: Setup API routes

**Files:**
- Create: `app/api/setup/profile/route.ts`, `app/api/setup/market/route.ts`, `app/api/setup/fetch/route.ts`
- Modify: `lib/db/index.ts` (export `dbClient` = the `@libsql/client` `Client` used to build `db`, cached like `db`)

**Interfaces:**
- `GET /api/setup/profile` → `200 { ok: true, profile: ProfileV2, demo: boolean, lanes: LaneDef[] }`.
- `POST /api/setup/profile` body `{ profile: unknown }` → `403 { ok: false, error: "Demo profile is read-only; run npm run setup on your real GigOS." }` when `GIGOS_DEMO === "1"`; `422 { ok: false, error }` on validation; else `writeProfile`, `applyProfileToDb(dbClient, prev, next)`, `revalidatePath("/", "layout")`, `200 { ok: true, rebanded, rescored }`.
- `GET /api/setup/market?lane=<id|other:text>&refresh=1` → `400` when `resolveLane` fails; cached `lane.market` from the profile when present and no `refresh`; else `fetchMarket` → `200 { ok: true, snapshot, cached: boolean }`; `503 { ok: false, error: "Couldn't reach Freelancer.com. Try again, or type your 3 trends by hand." }` on `MarketUnavailableError`.
- `POST /api/setup/fetch` → `fetchLiveGigs({ client: dbClient, profile: readProfile(), replaceSeeded: GIGOS_DEMO === "1" })`, `revalidatePath("/triage", "page")`, `200 { ok: true, result }`.

- [ ] **Step 1: Implement the three routes and the `dbClient` export** (read the route-handler page in `node_modules/next/dist/docs/` first).
- [ ] **Step 2: Verify by curl against `npm run dev` (:3313)** with `GIGOS_PROFILE=/tmp/gigos-try.json` exported in that shell so your real profile is untouched:
  `curl -s localhost:3313/api/setup/profile | head -c 200` → `{"ok":true,"profile":{"version":2…`
  `curl -s "localhost:3313/api/setup/market?lane=shopify" | head -c 120` → `{"ok":true,"snapshot":{"fetchedAt"…`
  `curl -s -X POST localhost:3313/api/setup/profile -H 'content-type: application/json' -d '{"profile":{"version":2,"name":"","headline":"","lanes":[],"offLane":[],"budgetFloor":{"hourlyUsd":30,"fixedUsd":1500},"budgetBelow":{"hourlyUsd":15,"fixedUsd":300},"fit":{"weights":{"skills":50,"budget":25,"competition":10,"engagement":5,"platform":10},"cutoffs":{"strong":40,"stretch":60}}}}'` → `422` with `Stretch must be below Strong`.
- [ ] **Step 3: Commit** — `git add app/api/setup lib/db/index.ts && git commit -m "Setup API: profile read/write, market, live fetch"`

### Task 14: The Setup page

**Files:**
- Create: `app/setup/page.tsx`, `components/setup-wizard.tsx`
- Modify: `components/app-shell.tsx` (NAV gains `{ href: "/setup", label: "Setup", icon: Settings, chord: "G U" }` as the last item)

**Interfaces:**
- `app/setup/page.tsx` (server): `const profile = readProfile(); const demo = process.env.GIGOS_DEMO === "1";` → `<SetupWizard initial={profile} lanes={LANES} demo={demo} />`; header copy: eyebrow `Setup`, h1 `Tell GigOS what you bid on`.
- `SetupWizard({ initial, lanes, demo }: { initial: ProfileV2; lanes: LaneDef[]; demo: boolean })` (client): step from `useSearchParams().get("step")` ∈ `lane | market | fit | rates` (default `lane`), `?add=1` means append; root `<section data-step={step}>`. Structural markers the smoke greps for: `input[type=radio][name=lane]` (12 + `other` with `input[name=lane-other]`), `input[type=checkbox][name=trend]` (max 3 checked; a 4th click is ignored and a hint shows), `input[name="weight-skills"]` … `weight-platform`, `input[name="cutoff-strong"]`, `input[name="cutoff-stretch"]`, `input[name="floor-hourly"]`, `input[name="floor-fixed"]`, `input[name="off-lane"]`, `button[data-action="save"]`. Market step shows the table (`<table data-market>` with columns `#, name (link to url), rate, rating, jobs, country`), the trends checklist with counts, a `Refresh market` button (`?refresh=1`), and on 503 the offline message with three free-text trend inputs (`input[name=trend-manual]`). Save: `POST /api/setup/profile` with the built profile (`laneFromPick` + snapshot + fit + rates, `upsertLane` or replace), toast the result, `router.push("/triage")`. In `demo`, every input is `disabled` and `<p data-demo-notice>` shows the read-only text.
- Styling: existing `Button`, `Input`, `Label`, `Card` from `components/ui`; light/gold tokens; the stepper copy `1 Lane · 2 Market · 3 Fit · 4 Rates`.

- [ ] **Step 1: Implement the page, the wizard and the nav item** (read the page/`useSearchParams` docs in `node_modules/next/dist/docs/` first; `useSearchParams` needs a `Suspense` boundary).
- [ ] **Step 2: Verify** — `npx tsc --noEmit` → 0; with `GIGOS_PROFILE=/tmp/gigos-try.json npm run dev`: `curl -s "localhost:3313/setup" | grep -o 'name="lane"' | wc -l` → 13; walk the four steps in the browser once (Shopify → 3 trends → change Strong to 80 → save) and confirm `/tmp/gigos-try.json` has the lane and `cutoffs.strong` 80.
- [ ] **Step 3: Commit** — `git add app/setup components/setup-wizard.tsx components/app-shell.tsx && git commit -m "Setup page: lane, market, fit, rates"`

### Task 15: Market card on Discover

**Files:**
- Create: `components/market-card.tsx`
- Modify: `app/triage/page.tsx`

**Interfaces:**
- `app/triage/page.tsx` computes `laneCards = profile.lanes.map((l) => ({ id: l.id, label: l.label, trends: l.trends, rateRange: minmax of l.market?.top rates excluding null, fetchedAt: l.market?.fetchedAt ?? null }))` and renders `<MarketCard lanes={laneCards} />` between the header and `<JobBoard>`.
- `MarketCard({ lanes })` (client): per lane one line `"<label> · <t1>, <t2>, <t3> · top-earner rate $<min>–<max>/h · market fetched <date>"` (`rateRange` null → `rate unknown`; `fetchedAt` null → `market not fetched`); links `change` → `/setup?step=lane`, `add a lane` → `/setup?step=lane&add=1`; button `Fetch live gigs` (`data-action="fetch-live"`) → `POST /api/setup/fetch`, toast `"<label>: <kept> kept"` per lane or the `skipped` text, then `router.refresh()`. No lanes → one line `No lane yet.` with a `Set up GigOS` link. Root `<aside data-market-card>`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify** — `curl -s localhost:3313/triage | grep -c 'data-market-card'` → 1; click `Fetch live gigs` once against the try profile; the toast names the lane and Discover gains rows.
- [ ] **Step 3: Commit** — `git add components/market-card.tsx app/triage/page.tsx && git commit -m "Discover shows the lane market card and can fetch live gigs"`

### Task 16: Skill, README, docs and the Phase C gate

**Files:**
- Modify: `skills/gigos/SKILL.md` (Install section: after install, `npm run setup`; new **Set up** section per the design: `--market <lane> --json` first, ask in chat one step at a time, then `npm run setup -- … --yes`; profile section rewritten around lanes/trends; commands table gains `Add a lane`, `Show the market`, `Refresh market`), `README.md` ("Your lane" → "Your lanes": the four steps, both doors, the weights list, multi-lane; "Choose your AI" unchanged), `launch/DEMO-VIDEO-SCRIPT.md` (0:35 segment: show `npm run setup -- --market shopify` output instead of `cat gigos.profile.json`), `launch/LAUNCH-CHECKLIST.md` (tick the new work), `EVOLUTION.md`.

- [ ] **Step 1: Write the doc changes.**
- [ ] **Step 2: Gate** — `npx tsc --noEmit` → 0; `npx vitest run` → green; `npm run demo` then: `curl -s localhost:3314/setup | grep -c 'data-demo-notice'` → 1, `curl -s localhost:3314/triage | grep -c 'data-market-card'` → 1, `curl -s -o /dev/null -w '%{http_code}' -X POST localhost:3314/api/setup/profile -H 'content-type: application/json' -d '{"profile":{}}'` → 403; `node scripts/launch-screens.mjs` re-captures the screens (add `["07-setup", "http://localhost:3314/setup?step=market"]` to its list); open `launch/screens/gigos_07-setup.png` and `gigos_01-discover.png` and look at them.
- [ ] **Step 3: Commit** — `git commit -am "Skill, README and launch kit cover setup, lanes and the market"` then `git push origin launch/linkedin-prep` (or the feature branch).
