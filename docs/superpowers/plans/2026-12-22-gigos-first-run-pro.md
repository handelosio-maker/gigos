# GigOS First Run and GigOS Pro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new user's first open lands on the lane question and ends on their own Discover; the app knows a Free plan (1 lane, 10 gigs per lane) and a Pro plan (unlimited lanes, 50 per lane) unlocked by a key sold as a Stripe subscription and checked against a small license service, all behind one switch that stays off for the launch.

**Architecture:** Phase 1 adds pure modules under `lib/` (`pro.ts` switch and copy, `plan.ts` rules, `license.ts` cache + check, `env-file.ts`, `first-run.ts`) and threads them through the two existing doors (`scripts/setup.ts`, `/setup` + `/api/setup/*`), the fetch (`lib/live-gigs.ts`) and `proxy.ts`. Phase 2 adds a second role to the same app (`GIGOS_ROLE=service`): a keys table in Postgres behind a `KeysStore` interface, a license endpoint, Stripe Checkout and webhook behind a `StripeGateway` interface, unlock and legal pages, all unit-tested against in-memory doubles and smoke-tested once against Stripe test mode. The gigs never pass through the service.

**Tech Stack:** Next.js 16.2 app router, React 19, TypeScript 5, vitest 4, `tsx`, Node 26 (`process.loadEnvFile`, `node:http` in tests), drizzle-orm (SQLite today; `drizzle-orm/postgres-js` + `postgres` for the service), `stripe` SDK. New dependencies: `postgres`, `stripe` (Phase 2 only).

**Spec:** `docs/superpowers/specs/2026-12-22-gigos-first-run-paid-feed-design.md`

## Global Constraints

- Read the relevant page in `node_modules/next/dist/docs/` before writing proxy, route, page or layout code (AGENTS.md). `proxy.md` for Task 4 and 8; `route-handlers` for Tasks 5, 10, 11; `layout.md` for Task 8.
- `lib/pro.ts`, `lib/plan.ts`, `lib/license.ts`, `lib/env-file.ts`, `lib/load-env.ts`, `lib/first-run.ts`, `lib/profile-cache.ts`, `lib/role.ts`, `lib/service/keys.ts`, `lib/service/key-format.ts`, `lib/service/license-route.ts`, `lib/service/events.ts`, `lib/service/checkout.ts`, `lib/service/stripe.ts` import no `server-only`, no `@/lib/db`, nothing from `app/` or `components/`. Only `lib/service/pg.ts` imports `postgres`; only `lib/service/stripe-real.ts` imports `stripe`.
- Exact constants in `lib/pro.ts`: `UNLOCK_URL = ""`, `SERVICE_URL = ""`, `PLAN_NAME = "GigOS Pro"`, `GATE_LINE = "10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key."`. Env overrides, for tests and for Pranav's own trial only: `GIGOS_UNLOCK_URL`, `GIGOS_SERVICE_URL`. The switch is on when `unlockUrl() !== ""`.
- Plans: `FREE = { tier: "free", maxLanes: 1, perLane: 10 }`, `PRO = { tier: "pro", maxLanes: null, perLane: 50 }`, and `LAUNCH = { tier: "pro", maxLanes: null, perLane: 10 }`, which is what everyone gets while the switch is off: tier "pro" so no gate renders anywhere, and today's limits exactly (every lane, 10 per lane).
- License cache `gigos.license.json` (gitignored) at `GIGOS_LICENSE_FILE ?? <cwd>/gigos.license.json`; a check is fresh for 24 h; a good check holds for 7 days while the service is unreachable. The key lives in `.env.local` as `GIGOS_KEY` (`GIGOS_ENV_FILE` overrides the file path for tests). Key format `^gk_[0-9A-Za-z]{32}$`.
- A machine with no key never sends a request to the service; a Free or Pro machine never sends gig requests anywhere but Freelancer (`GIGOS_FREELANCER_API ?? https://www.freelancer.com/api`, the override exists for tests). Tests assert this on the fake `fetchImpl`.
- Demo (`GIGOS_DEMO=1`) never redirects on first run; its key field is disabled; the demo profile keeps one lane.
- Stripe only in test mode during gates, only on localhost, only Stripe's published test cards; secrets only in `.env.local` (gitignored) or Vercel env. Never commit a key, a price id or a webhook secret.
- Every phase gate: `npx tsc --noEmit` exit 0, `npx vitest run` green, the phase's real run, `grep -rn "pranavpatil\|Pranav Patil" lib app components scripts --include='*.ts' --include='*.tsx'` empty.
- Commit after every task; imperative message ending with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. No prod deploy without Pranav's explicit OK and `ALLOW_PROD=1` (his global rule).

## Review Focus

1. Switch off must change nothing: a two-lane profile with no key fetches both lanes, 10 each, no gate text on any page, no Key step (Task 3 test `switch off keeps every lane`, Task 6 gate grep `data-gate` = 0).
2. Service unreachable within 7 days of a good check still counts as Pro; after 7 days it is Free with a dated reason (Task 2 tests `grace holds for 7 days` and `grace ends with a dated reason`).
3. `--key ""` removes the key from `.env.local` and clears the cache, so the next fetch is Free (Task 5a test `--key "" removes the key and the cache`).
4. Webhook replay and out-of-order delivery: `checkout.session.completed` twice issues one key; `customer.subscription.deleted` arriving before `checkout.session.completed` ends with `canceled` (Task 11 tests `replayed checkout issues one key`, `late checkout after cancel stays canceled`).
5. The first-run redirect must never catch `/setup`, `/api/*`, `/_next/*`, files with an extension, the demo or the service role, and must not loop (Task 4 test `firstRunRedirect leaves system paths alone`).

---

## Phase 1 — First run and the plan rules, switch off (ships with the launch)

Gate at the end of Task 6.

### Task 1: The switch, the copy and the plan rules

**Files:**
- Create: `lib/pro.ts`, `lib/plan.ts`
- Test: `lib/__tests__/plan.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // lib/pro.ts
  export const UNLOCK_URL = "";          // set to the real checkout URL when the service is live (Task 13)
  export const SERVICE_URL = "";         // the service origin, same moment
  export const PLAN_NAME = "GigOS Pro";
  export const GATE_LINE = "10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key.";
  export type Env = Record<string, string | undefined>;
  export function unlockUrl(env: Env = process.env): string;   // env.GIGOS_UNLOCK_URL ?? UNLOCK_URL
  export function serviceUrl(env: Env = process.env): string;  // env.GIGOS_SERVICE_URL ?? SERVICE_URL, trailing "/" removed
  export function proLive(env: Env = process.env): boolean;    // unlockUrl(env) !== ""
  // lib/plan.ts
  export type PlanTier = "free" | "pro";
  export interface Plan { tier: PlanTier; maxLanes: number | null; perLane: number }
  export const FREE: Plan; export const PRO: Plan; export const LAUNCH: Plan;   // LAUNCH = today's behaviour while the switch is off
  export interface LicenseVerdict { tier: PlanTier; reason: string | null }
  export interface PlanInForce { plan: Plan; reason: string | null }
  export function planFor(live: boolean, verdict: LicenseVerdict | null): PlanInForce;  // !live → { LAUNCH, null }; live && verdict?.tier === "pro" → { PRO, null }; else { FREE, verdict?.reason ?? "no key" }
  export function lanesAllowed(plan: Plan, laneCount: number): number;                 // plan.maxLanes === null ? laneCount : Math.min(laneCount, plan.maxLanes)
  ```

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { FREE, LAUNCH, PRO, lanesAllowed, planFor } from "../plan";
import { GATE_LINE, proLive, serviceUrl, unlockUrl } from "../pro";

describe("the switch", () => {
  it("is off until a URL exists, and env can flip it", () => {
    expect(unlockUrl({})).toBe("");
    expect(proLive({})).toBe(false);
    expect(unlockUrl({ GIGOS_UNLOCK_URL: "https://gigos.example/unlock" })).toBe("https://gigos.example/unlock");
    expect(proLive({ GIGOS_UNLOCK_URL: "https://gigos.example/unlock" })).toBe(true);
    expect(serviceUrl({ GIGOS_SERVICE_URL: "http://127.0.0.1:4100/" })).toBe("http://127.0.0.1:4100");
    expect(GATE_LINE).toBe("10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key.");
  });
});

describe("planFor", () => {
  it("is today's behaviour for everyone while the switch is off", () => {
    expect(planFor(false, null)).toEqual({ plan: LAUNCH, reason: null });
    expect(planFor(false, { tier: "free", reason: "canceled" })).toEqual({ plan: LAUNCH, reason: null });
    expect(LAUNCH).toEqual({ tier: "pro", maxLanes: null, perLane: 10 });
  });
  it("follows the license once the switch is on", () => {
    expect(planFor(true, null)).toEqual({ plan: FREE, reason: "no key" });
    expect(planFor(true, { tier: "pro", reason: null })).toEqual({ plan: PRO, reason: null });
    expect(planFor(true, { tier: "free", reason: "canceled" })).toEqual({ plan: FREE, reason: "canceled" });
  });
  it("lanesAllowed caps only the free plan", () => {
    expect(lanesAllowed(FREE, 3)).toBe(1);
    expect(lanesAllowed(FREE, 0)).toBe(0);
    expect(lanesAllowed(PRO, 3)).toBe(3);
    expect(FREE).toEqual({ tier: "free", maxLanes: 1, perLane: 10 });
    expect(PRO).toEqual({ tier: "pro", maxLanes: null, perLane: 50 });
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run lib/__tests__/plan.test.ts` → FAIL, modules missing.
- [ ] **Step 3: Implement `lib/pro.ts` and `lib/plan.ts`** per the interfaces.
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/pro.ts lib/plan.ts lib/__tests__/plan.test.ts && git commit -m "Add the Pro switch, the gate copy and the Free/Pro plan rules"`

### Task 2: License cache and check, the env-file writer, env loading for scripts

**Files:**
- Create: `lib/license.ts`, `lib/env-file.ts`, `lib/load-env.ts`
- Modify: `.gitignore` (add `gigos.license.json`)
- Test: `lib/__tests__/license.test.ts`, `lib/__tests__/env-file.test.ts`

**Interfaces:**
- Consumes: `LicenseVerdict`, `planFor`, `PlanInForce` (Task 1), `proLive`, `serviceUrl` (Task 1).
- Produces:
  ```ts
  // lib/license.ts
  export type LicenseStatus = "active" | "past_due" | "canceled" | "unknown";
  export interface LicenseCache { key: string; status: LicenseStatus; renewsAt: string | null; checkedAt: string }
  export const FRESH_MS = 24 * 3600_000; export const GRACE_MS = 7 * 24 * 3600_000;
  export const KEY_RE = /^gk_[0-9A-Za-z]{32}$/;
  export function licenseFile(env: Env = process.env): string;              // env.GIGOS_LICENSE_FILE ?? path.join(process.cwd(), "gigos.license.json")
  export function readLicenseCache(file?: string): LicenseCache | null;     // missing or corrupt → null
  export function writeLicenseCache(c: LicenseCache, file?: string): void;
  export function clearLicenseCache(file?: string): void;
  export function verdictFrom(key: string | undefined, cache: LicenseCache | null, now: Date): LicenseVerdict & { needsCheck: boolean };
  //   no key → { free, "no key", false }; bad format → { free, "key is not a GigOS key", false }
  //   cache null or cache.key !== key → { free, "key not checked yet", true }
  //   age = now - checkedAt; status active: age ≤ FRESH → { pro, null, false }; FRESH < age ≤ GRACE → { pro, null, true }; age > GRACE → { free, `couldn't reach the GigOS service since <checkedAt as YYYY-MM-DD>`, true }
  //   past_due → { free, "subscription payment is past due", age > FRESH }; canceled → { free, "subscription canceled", age > FRESH }; unknown → { free, "key not accepted", age > FRESH }
  export async function checkLicense(key: string, opts: { serviceUrl: string; fetchImpl?: typeof fetch; now?: Date; file?: string }): Promise<LicenseCache | null>;
  //   GET `${serviceUrl}/api/license/key` with `authorization: Bearer <key>`, 10 s timeout; 200 { status, renewsAt } → write + return; 401 → write status "unknown" + return; anything else / network error → return null, cache untouched
  export async function licenseVerdict(opts: { key?: string; serviceUrl: string; fetchImpl?: typeof fetch; now?: Date; file?: string }): Promise<LicenseVerdict>;
  //   v = verdictFrom(key, readLicenseCache(file), now); if v.needsCheck && key && serviceUrl: await checkLicense(...) then recompute; return { tier, reason } only
  export async function resolvePlan(env?: Env, opts?: { fetchImpl?: typeof fetch; now?: Date; file?: string }): Promise<PlanInForce>;
  //   !proLive(env) → planFor(false, null) with no I/O; else planFor(true, await licenseVerdict({ key: env.GIGOS_KEY, serviceUrl: serviceUrl(env), ... }))
  // lib/env-file.ts
  export function envFile(env: Env = process.env): string;                 // env.GIGOS_ENV_FILE ?? path.join(process.cwd(), ".env.local")
  export function readEnvValue(file: string, name: string): string | undefined;
  export function upsertEnvLine(file: string, name: string, value: string | null): void;  // replace `NAME=...` line or append; null removes it; other lines untouched; creates the file; trailing newline
  // lib/load-env.ts
  export function loadLocalEnv(cwd = process.cwd()): void;  // process.loadEnvFile(".env.local") then (".env") when each exists; existing process.env wins; never throws
  ```

- [ ] **Step 1: Write the failing tests**

```ts
// lib/__tests__/license.test.ts
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkLicense, licenseVerdict, readLicenseCache, resolvePlan, verdictFrom, writeLicenseCache, type LicenseCache } from "../license";

const KEY = "gk_" + "a".repeat(32);
const day = 24 * 3600_000;
const at = (iso: string) => new Date(iso);
const cache = (o: Partial<LicenseCache>): LicenseCache => ({ key: KEY, status: "active", renewsAt: "2027-01-22T00:00:00.000Z", checkedAt: "2026-12-22T12:00:00.000Z", ...o });
const tmp = () => path.join(mkdtempSync(path.join(tmpdir(), "gigos-lic-")), "gigos.license.json");
const service = (status: number, body: unknown, seen: string[] = []) =>
  (async (u: string, init?: RequestInit) => { seen.push(`${u} ${new Headers(init?.headers).get("authorization")}`); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;

describe("verdictFrom", () => {
  it("has no key, a bad key, an unchecked key", () => {
    expect(verdictFrom(undefined, null, at("2026-12-22T12:00:00Z"))).toEqual({ tier: "free", reason: "no key", needsCheck: false });
    expect(verdictFrom("nope", null, at("2026-12-22T12:00:00Z"))).toEqual({ tier: "free", reason: "key is not a GigOS key", needsCheck: false });
    expect(verdictFrom(KEY, null, at("2026-12-22T12:00:00Z"))).toEqual({ tier: "free", reason: "key not checked yet", needsCheck: true });
    expect(verdictFrom(KEY, cache({ key: "gk_" + "b".repeat(32) }), at("2026-12-22T12:00:00Z")).needsCheck).toBe(true);
  });
  it("is Pro while fresh, Pro-but-recheck when stale", () => {
    expect(verdictFrom(KEY, cache({}), at("2026-12-23T11:00:00Z"))).toEqual({ tier: "pro", reason: null, needsCheck: false });
    expect(verdictFrom(KEY, cache({}), at("2026-12-23T13:00:00Z"))).toEqual({ tier: "pro", reason: null, needsCheck: true });
  });
  it("grace holds for 7 days", () => {
    expect(verdictFrom(KEY, cache({}), new Date(at("2026-12-22T12:00:00Z").getTime() + 7 * day)).tier).toBe("pro");
  });
  it("grace ends with a dated reason", () => {
    const v = verdictFrom(KEY, cache({}), new Date(at("2026-12-22T12:00:00Z").getTime() + 7 * day + 1));
    expect(v).toEqual({ tier: "free", reason: "couldn't reach the GigOS service since 2026-12-22", needsCheck: true });
  });
  it("names the status when the subscription is not active", () => {
    expect(verdictFrom(KEY, cache({ status: "past_due" }), at("2026-12-22T13:00:00Z"))).toEqual({ tier: "free", reason: "subscription payment is past due", needsCheck: false });
    expect(verdictFrom(KEY, cache({ status: "canceled" }), at("2026-12-24T13:00:00Z"))).toEqual({ tier: "free", reason: "subscription canceled", needsCheck: true });
    expect(verdictFrom(KEY, cache({ status: "unknown" }), at("2026-12-22T13:00:00Z")).reason).toBe("key not accepted");
  });
});

describe("checkLicense", () => {
  it("writes the cache on 200 and on 401, leaves it alone on failure", async () => {
    const file = tmp();
    const seen: string[] = [];
    const now = at("2026-12-22T12:00:00Z");
    const ok = await checkLicense(KEY, { serviceUrl: "http://svc", fetchImpl: service(200, { ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" }, seen), now, file });
    expect(ok).toEqual(cache({}));
    expect(seen[0]).toBe(`http://svc/api/license/key Bearer ${KEY}`);
    expect(readLicenseCache(file)).toEqual(cache({}));
    expect(await checkLicense(KEY, { serviceUrl: "http://svc", fetchImpl: service(401, { ok: false }), now, file })).toMatchObject({ status: "unknown" });
    writeLicenseCache(cache({}), file);
    expect(await checkLicense(KEY, { serviceUrl: "http://svc", fetchImpl: service(500, {}), now, file })).toBeNull();
    expect(readLicenseCache(file)).toEqual(cache({}));
    writeFileSync(file, "{ nope");
    expect(readLicenseCache(file)).toBeNull();
  });
});

describe("licenseVerdict and resolvePlan", () => {
  it("never calls the service without a key, and checks once when stale", async () => {
    const file = tmp();
    const seen: string[] = [];
    const fetchImpl = service(200, { ok: true, status: "active", renewsAt: null }, seen);
    expect(await licenseVerdict({ key: undefined, serviceUrl: "http://svc", fetchImpl, file })).toEqual({ tier: "free", reason: "no key" });
    expect(seen).toEqual([]);
    expect(await licenseVerdict({ key: KEY, serviceUrl: "http://svc", fetchImpl, file, now: at("2026-12-22T12:00:00Z") })).toEqual({ tier: "pro", reason: null });
    expect(seen).toHaveLength(1);
    expect(await licenseVerdict({ key: KEY, serviceUrl: "http://svc", fetchImpl, file, now: at("2026-12-22T13:00:00Z") })).toEqual({ tier: "pro", reason: null });
    expect(seen).toHaveLength(1);
  });
  it("resolvePlan is Pro with no I/O while the switch is off", async () => {
    const seen: string[] = [];
    const r = await resolvePlan({}, { fetchImpl: service(500, {}, seen), file: tmp() });
    expect(r.plan.tier).toBe("pro");
    expect(seen).toEqual([]);
  });
  it("resolvePlan is Free with the reason once the switch is on and the service says canceled", async () => {
    const file = tmp();
    writeLicenseCache(cache({ status: "canceled", checkedAt: "2026-12-22T12:00:00.000Z" }), file);
    const r = await resolvePlan({ GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: "http://svc", GIGOS_KEY: KEY }, { fetchImpl: service(500, {}), file, now: at("2026-12-22T13:00:00Z") });
    expect(r).toEqual({ plan: { tier: "free", maxLanes: 1, perLane: 10 }, reason: "subscription canceled" });
  });
});
```

```ts
// lib/__tests__/env-file.test.ts
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readEnvValue, upsertEnvLine } from "../env-file";

describe("upsertEnvLine", () => {
  it("creates, replaces, keeps neighbours and removes", () => {
    const f = path.join(mkdtempSync(path.join(tmpdir(), "gigos-env-")), ".env.local");
    upsertEnvLine(f, "GIGOS_KEY", "gk_1");
    expect(readFileSync(f, "utf8")).toBe("GIGOS_KEY=gk_1\n");
    writeFileSync(f, "# mine\nGIGOS_LLM=ollama\nGIGOS_KEY=gk_1\n");
    upsertEnvLine(f, "GIGOS_KEY", "gk_2");
    expect(readFileSync(f, "utf8")).toBe("# mine\nGIGOS_LLM=ollama\nGIGOS_KEY=gk_2\n");
    expect(readEnvValue(f, "GIGOS_KEY")).toBe("gk_2");
    upsertEnvLine(f, "GIGOS_KEY", null);
    expect(readFileSync(f, "utf8")).toBe("# mine\nGIGOS_LLM=ollama\n");
    expect(readEnvValue(f, "GIGOS_KEY")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run to verify it fails** — both files FAIL, modules missing.
- [ ] **Step 3: Implement the three modules; add `gigos.license.json` to `.gitignore`.** `loadLocalEnv` uses `process.loadEnvFile` inside try/catch per file.
- [ ] **Step 4: Run** — `npx vitest run lib/__tests__/license.test.ts lib/__tests__/env-file.test.ts` → PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/license.ts lib/env-file.ts lib/load-env.ts .gitignore lib/__tests__/license.test.ts lib/__tests__/env-file.test.ts && git commit -m "Add the license cache and check, the env-file writer and env loading for scripts"`

### Task 3: The fetch follows the plan

**Files:**
- Modify: `lib/live-gigs.ts`, `lib/market.ts` (read the Freelancer base from `freelancerApi()`), `scripts/fetch-live-gigs.ts`, `app/api/setup/fetch/route.ts`
- Create: `lib/freelancer.ts`
- Test: `lib/__tests__/live-gigs.test.ts` (extend)

**Interfaces:**
- Consumes: `Plan`, `LAUNCH`, `PRO`, `FREE`, `lanesAllowed` (Task 1); `resolvePlan` (Task 2); `loadLocalEnv` (Task 2).
- Produces:
  ```ts
  // lib/freelancer.ts
  export function freelancerApi(env: Env = process.env): string;   // env.GIGOS_FREELANCER_API ?? "https://www.freelancer.com/api", trailing "/" removed
  // lib/live-gigs.ts
  export interface LiveGigsResult { lanes: LaneFetchResult[]; skipped?: string; plan: PlanTier; skippedLanes: string[]; notice: string | null }
  export async function fetchLiveGigs(opts: { client; profile; plan?: Plan /* default LAUNCH */; perLane?: number /* default plan.perLane */; minScore?; replaceSeeded?; fetchImpl?; now? }): Promise<LiveGigsResult>;
  ```
- Behaviour: the Freelancer request uses `limit=${Math.max(20, perLane)}`; lanes past `lanesAllowed(plan, profile.lanes.length)` are not fetched, their labels go to `skippedLanes`, and `notice` is `"<first> waits for a key"` for one, `"<first> and <n-1> more lane(s) wait for a key"` for more (plural `lanes` when n-1 > 1). `market.ts` and `live-gigs.ts` build URLs from `freelancerApi()`.
- `scripts/fetch-live-gigs.ts`: `loadLocalEnv()` first; `const { plan, reason } = await resolvePlan();` pass `plan`; after the per-lane lines print `notice` when set; when `proLive() && plan.tier === "free"` print `GATE_LINE` and `unlockUrl()` on one more line (and `reason` when it is not "no key"). `app/api/setup/fetch`: same resolve, pass `plan`, return `result` as is.

- [ ] **Step 1: Write the failing tests** (append to `live-gigs.test.ts`; reuse its `project`, `api`, `memDb` helpers)

```ts
import { FREE, PRO } from "../plan";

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
    expect(seen.every((u) => u.includes("query=a&") || u.includes("query=b&") || u.includes("query=c&"))).toBe(true);
    expect(seen.every((u) => u.startsWith("https://www.freelancer.com/api/"))).toBe(true);
    expect(r.skippedLanes).toEqual(["Copywriting & content", "Design & branding"]);
    expect(r.notice).toBe("Copywriting & content and 1 more lane wait for a key");
    expect(seen[0]).toContain("limit=20");
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL (`plan`, `skippedLanes`, `notice` missing; `limit=50` not sent).
- [ ] **Step 3: Implement**: `lib/freelancer.ts`; thread `plan` through `fetchLiveGigs`; switch `market.ts` and `live-gigs.ts` to `freelancerApi()`; update the two callers as described.
- [ ] **Step 4: Run** — `npx vitest run` all green; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/freelancer.ts lib/live-gigs.ts lib/market.ts scripts/fetch-live-gigs.ts app/api/setup/fetch/route.ts lib/__tests__/live-gigs.test.ts && git commit -m "The live-gig fetch follows the plan: 50 per lane on Pro, first lane only on Free"`

### Task 4: First run: redirect, welcome, fetch after save, `--fetch`

**Files:**
- Create: `lib/first-run.ts`, `lib/profile-cache.ts`
- Modify: `proxy.ts`, `app/setup/page.tsx`, `components/setup-wizard.tsx`, `scripts/setup.ts`
- Test: `lib/__tests__/first-run.test.ts`, `lib/__tests__/setup-cli.test.ts` (extend)

**Interfaces:**
- Consumes: `readProfileSafe`, `profileFile` (existing); `fetchLiveGigs`, `resolvePlan` (Tasks 2–3); `freelancerApi` (Task 3).
- Produces:
  ```ts
  // lib/first-run.ts
  export const FIRST_RUN_PATH = "/setup?first=1";
  export function firstRunRedirect(pathname: string, hasLane: boolean, ctx: { demo: boolean; service: boolean }): string | null;
  //   null when hasLane, ctx.demo, ctx.service, or pathname starts with "/setup", "/api/", "/_next/", "/unlock", "/legal", or matches /\.[a-z0-9]+$/i; else FIRST_RUN_PATH
  // lib/profile-cache.ts
  export function hasLaneCached(file: string = profileFile()): boolean;   // statSync mtimeMs + size as the cache key; re-reads via readProfileSafe only when changed; missing file → false
  ```
- `proxy.ts`: keep the Basic-auth block; then `const to = firstRunRedirect(request.nextUrl.pathname, hasLaneCached(), { demo: process.env.GIGOS_DEMO === "1", service: process.env.GIGOS_ROLE === "service" }); if (to) return NextResponse.redirect(new URL(to, request.url));` and export `config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] }`.
- `app/setup/page.tsx`: `searchParams` is a Promise in Next 16 (`page.md`): `const { first } = await searchParams; const isFirst = first === "1"`; header copy when first: eyebrow `Welcome`, h1 `Welcome to GigOS`, lead `Pick your lane; everything else follows.`; passes `first` to the wizard.
- `SetupWizard` gains `first?: boolean`: after a successful save when `first`, `POST /api/setup/fetch` (JSON body `{}`), toast its per-lane line or `skipped`, then `router.push("/triage")`.
- `scripts/setup.ts`: new flag `--fetch` (boolean); after the first save, interactive asks `Fetch your first 10 gigs now? (Y/n) › ` (Enter = yes); `fetchNow()` resolves the DB URL as today, runs the migrator when a `file:` DB does not exist, `resolvePlan()`, `fetchLiveGigs({ client, profile: next, plan, replaceSeeded: false })`, prints the per-lane lines and `notice`. `loadLocalEnv()` at the top of the script.

- [ ] **Step 1: Write the failing tests**

```ts
// lib/__tests__/first-run.test.ts
import { describe, expect, it } from "vitest";
import { FIRST_RUN_PATH, firstRunRedirect } from "../first-run";

const ctx = { demo: false, service: false };
describe("firstRunRedirect", () => {
  it("sends a laneless user to setup from any page", () => {
    expect(firstRunRedirect("/", false, ctx)).toBe(FIRST_RUN_PATH);
    expect(firstRunRedirect("/triage", false, ctx)).toBe(FIRST_RUN_PATH);
    expect(firstRunRedirect("/pipeline?x=1", false, ctx)).toBe(FIRST_RUN_PATH);
  });
  it("firstRunRedirect leaves system paths alone", () => {
    for (const p of ["/setup", "/setup?first=1", "/api/setup/profile", "/_next/static/a.js", "/favicon.ico", "/screens/01.png", "/unlock", "/legal/terms"]) {
      expect(firstRunRedirect(p, false, ctx)).toBeNull();
    }
  });
  it("never fires with a lane, in the demo or in the service role", () => {
    expect(firstRunRedirect("/triage", true, ctx)).toBeNull();
    expect(firstRunRedirect("/triage", false, { demo: true, service: false })).toBeNull();
    expect(firstRunRedirect("/triage", false, { demo: false, service: true })).toBeNull();
  });
});
```

```ts
// append to lib/__tests__/setup-cli.test.ts
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll } from "vitest";

const project = (id: number, title: string) => ({ id, title, description: `${title} brief`, seo_url: `p/${id}`, type: "fixed", budget: { minimum: 100, maximum: 3000 }, currency: { code: "USD" }, jobs: [{ name: "Shopify" }], time_submitted: 1, bid_stats: { bid_count: 3 } });
let freelancer: Server; let freelancerUrl = "";
beforeAll(async () => {
  freelancer = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("/projects/0.1/projects/active/")) {
      const q = decodeURIComponent(new URL(req.url, "http://x").searchParams.get("query") ?? "");
      const list = q === "a" ? Array.from({ length: 12 }, (_, i) => project(i + 1, `A store ${i}`)) : [];
      res.end(JSON.stringify({ result: { projects: list } }));
    } else res.end(JSON.stringify({ result: { users: [] } }));
  });
  await new Promise<void>((r) => freelancer.listen(0, "127.0.0.1", r));
  const addr = freelancer.address() as { port: number };
  freelancerUrl = `http://127.0.0.1:${addr.port}/api`;
});
afterAll(() => freelancer.close());

describe("npm run setup --fetch", () => {
  it("creates the database when missing and fetches the first lane", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-setup-"));
    const env = { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/fresh.db`, GIGOS_FREELANCER_API: freelancerUrl };
    const r = run(["--lane", "shopify", "--trends", "A,B,C", "--yes", "--fetch"], env);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Shopify / e-commerce: 12 fetched, 10 kept, 10 new");
    expect(existsSync(`${dir}/fresh.db`)).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run lib/__tests__/first-run.test.ts lib/__tests__/setup-cli.test.ts` → FAIL.
- [ ] **Step 3: Implement** the two modules, the proxy change (read `proxy.md` first), the page and wizard changes, and `--fetch` / the interactive question.
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0. Then by hand: `D=$(mktemp -d); GIGOS_PROFILE=$D/p.json DATABASE_URL=file:$D/x.db npx tsx scripts/migrate.ts && GIGOS_PROFILE=$D/p.json DATABASE_URL=file:$D/x.db npx next dev --port 3317` → `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' localhost:3317/triage` prints `307 http://localhost:3317/setup?first=1`; `curl -s localhost:3317/setup?first=1 | grep -c "Welcome to GigOS"` → 1; `curl -s -o /dev/null -w '%{http_code}\n' localhost:3317/api/setup/profile` → 200 (no redirect). Stop the server.
- [ ] **Step 5: Commit** — `git add lib/first-run.ts lib/profile-cache.ts proxy.ts app/setup/page.tsx components/setup-wizard.tsx scripts/setup.ts lib/__tests__/first-run.test.ts lib/__tests__/setup-cli.test.ts && git commit -m "First run opens on the lane question and ends on Discover with the first gigs"`

### Task 5a: Lane rules and the key slot in the terminal and the API (switch on only)

**Files:**
- Modify: `scripts/setup.ts`, `app/api/setup/profile/route.ts`, `scripts/install.sh` (closing text mentions `npm run setup -- --key` once the tier exists; keep one line)
- Create: `app/api/setup/key/route.ts`, `lib/key-slot.ts`
- Test: `lib/__tests__/key-slot.test.ts`, `lib/__tests__/setup-cli.test.ts` (extend)

**Interfaces:**
- Consumes: `resolvePlan`, `checkLicense`, `clearLicenseCache`, `KEY_RE` (Task 2); `upsertEnvLine`, `envFile` (Task 2); `proLive`, `unlockUrl`, `serviceUrl`, `GATE_LINE` (Task 1); `lanesAllowed` (Task 1).
- Produces:
  ```ts
  // lib/key-slot.ts
  export interface KeySlotState { live: boolean; tier: PlanTier; reason: string | null; status: LicenseStatus | null; renewsAt: string | null; hasKey: boolean; unlockUrl: string }
  export async function keySlotState(env?: Env, opts?: { fetchImpl?; now?; force?: boolean; file?: string }): Promise<KeySlotState>;  // force → check even when fresh
  export async function saveKey(key: string | null, env?: Env, opts?: { fetchImpl?; now?; envFilePath?: string; licenseFile?: string }): Promise<KeySlotState>;
  //   key null or "" → upsertEnvLine(.., "GIGOS_KEY", null), delete env.GIGOS_KEY, clearLicenseCache; else KEY_RE or throw Error("That is not a GigOS key (gk_ + 32 characters)"); upsert, env.GIGOS_KEY = key, clearLicenseCache, then keySlotState with force
  export function laneLimitError(plan: Plan, prevLanes: number, nextLanes: number): string | null;  // null unless nextLanes > prevLanes && plan.maxLanes !== null && nextLanes > plan.maxLanes; else GATE_LINE
  ```
- `GET /api/setup/key[?check=1]` → `200 keySlotState({ force: check })`. `POST /api/setup/key { key }` → `403` in demo; `422` on format error; else `200 saveKey(...)`. Both behind the same-origin guard for POST.
- `POST /api/setup/profile`: before applying, when `proLive()`: `const { plan } = await resolvePlan(); const err = laneLimitError(plan, prev?.lanes.length ?? 0, next.lanes.length); if (err) return 402 { ok: false, error: err, unlock: unlockUrl() }`.
- `scripts/setup.ts`: `--key <k>` (string; `--key ""` removes) runs `saveKey` and prints `Key saved · <PLAN_NAME> active until <date>` / `Key saved · not accepted: <reason>` / `Key saved · couldn't reach the GigOS service; it will be checked at the next fetch` (verdict reason "key not checked yet") / `Key removed`, exit 0, and returns without the four steps unless `--lane` is also given. `--add` and the interactive "Add another lane" check `laneLimitError(plan, prev.lanes.length, prev.lanes.length + 1)` when `proLive()`: print `GATE_LINE` and `unlockUrl()`, exit 1 (interactive: print and end the loop). At the end of the summary, when `proLive()` and the plan is Free, print the gate line once.

- [ ] **Step 1: Write the failing tests**

```ts
// lib/__tests__/key-slot.test.ts
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FREE, PRO } from "../plan";
import { keySlotState, laneLimitError, saveKey } from "../key-slot";
import { GATE_LINE } from "../pro";

const KEY = "gk_" + "c".repeat(32);
const live = { GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: "http://svc" };
const svc = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("key slot", () => {
  it("laneLimitError only when a save grows past the plan", () => {
    expect(laneLimitError(FREE, 0, 1)).toBeNull();
    expect(laneLimitError(FREE, 1, 2)).toBe(GATE_LINE);
    expect(laneLimitError(FREE, 3, 3)).toBeNull();
    expect(laneLimitError(FREE, 3, 2)).toBeNull();
    expect(laneLimitError(PRO, 1, 9)).toBeNull();
  });
  it("saveKey writes the env file, checks the key, and removes it again", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-key-"));
    const envFilePath = path.join(dir, ".env.local"), licenseFile = path.join(dir, "gigos.license.json");
    const env: Record<string, string | undefined> = { ...live };
    const s = await saveKey(KEY, env, { envFilePath, licenseFile, fetchImpl: svc(200, { ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" }) });
    expect(s).toMatchObject({ live: true, tier: "pro", hasKey: true, status: "active" });
    expect(readFileSync(envFilePath, "utf8")).toBe(`GIGOS_KEY=${KEY}\n`);
    expect(env.GIGOS_KEY).toBe(KEY);
    await expect(saveKey("abc", env, { envFilePath, licenseFile })).rejects.toThrow("not a GigOS key");
    const off = await saveKey(null, env, { envFilePath, licenseFile });
    expect(off).toMatchObject({ tier: "free", hasKey: false, reason: "no key" });
    expect(readFileSync(envFilePath, "utf8")).toBe("");
    expect(env.GIGOS_KEY).toBeUndefined();
  });
  it("keySlotState is Pro with the switch off and reports the switch", async () => {
    expect(await keySlotState({}, { file: path.join(mkdtempSync(path.join(tmpdir(), "k-")), "l.json") })).toMatchObject({ live: false, tier: "pro", unlockUrl: "" });
  });
});
```

```ts
// append to lib/__tests__/setup-cli.test.ts — a license service double on another port
let license: Server; let licenseUrl = ""; let licenseStatus = 200;
beforeAll(async () => {
  license = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.statusCode = licenseStatus;
    res.end(JSON.stringify(licenseStatus === 200 ? { ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" } : { ok: false }));
  });
  await new Promise<void>((r) => license.listen(0, "127.0.0.1", r));
  licenseUrl = `http://127.0.0.1:${(license.address() as { port: number }).port}`;
});
afterAll(() => license.close());

describe("npm run setup with the switch on", () => {
  const KEY = "gk_" + "d".repeat(32);
  function live(dir: string) {
    return { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/demo.db`, GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: licenseUrl, GIGOS_ENV_FILE: `${dir}/.env.local`, GIGOS_LICENSE_FILE: `${dir}/gigos.license.json` };
  }
  it("refuses a second lane without a key, allows it with one", () => {
    const { dir } = fresh();
    const env = live(dir);
    expect(run(["--lane", "shopify", "--trends", "A,B,C", "--yes"], env).status).toBe(0);
    const refused = run(["--lane", "wordpress", "--trends", "D,E,F", "--yes", "--add"], env);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("10 gigs per lane are free. Unlock more lanes");
    const keyed = run(["--key", KEY], env);
    expect(keyed.status, keyed.stderr).toBe(0);
    expect(keyed.stdout).toContain("Key saved");
    expect(readFileSync(`${dir}/.env.local`, "utf8")).toContain(`GIGOS_KEY=${KEY}`);
    const added = run(["--lane", "wordpress", "--trends", "D,E,F", "--yes", "--add"], env);
    expect(added.status, added.stderr).toBe(0);
    expect(JSON.parse(readFileSync(`${dir}/profile.json`, "utf8")).lanes).toHaveLength(2);
  });
  it('--key "" removes the key and the cache', () => {
    const { dir } = fresh();
    const env = live(dir);
    run(["--key", KEY], env);
    const r = run(["--key", ""], env);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Key removed");
    expect(readFileSync(`${dir}/.env.local`, "utf8")).not.toContain("GIGOS_KEY");
    expect(existsSync(`${dir}/gigos.license.json`)).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement** `lib/key-slot.ts`, the key route, the 402 in the profile route, the CLI flags and refusals, the installer line (read the route-handlers doc first).
- [ ] **Step 4: Run** — `npx vitest run` green; `npx tsc --noEmit` → 0. By hand with the switch on: `GIGOS_UNLOCK_URL=https://x/unlock GIGOS_PROFILE=<try> DATABASE_URL=file:<try.db> npm run dev` → a POST that grows lanes to 2 returns `402` with the gate line; `curl -s localhost:3313/api/setup/key` → `{"live":true,"tier":"free","reason":"no key",…}`.
- [ ] **Step 5: Commit** — `git add lib/key-slot.ts app/api/setup/key scripts/setup.ts app/api/setup/profile/route.ts scripts/install.sh lib/__tests__/key-slot.test.ts lib/__tests__/setup-cli.test.ts && git commit -m "Lane limit and the key slot behind the Pro switch, terminal and API"`

### Task 5b: The gate in the app: Key step, greyed lanes, Discover and Market card lines

**Files:**
- Modify: `components/setup-wizard.tsx` (step 5 `key` when `live`), `app/setup/page.tsx` (passes `keySlot: KeySlotState`), `app/triage/page.tsx` + `components/market-card.tsx` (gate line and waiting lanes when `live && tier === "free"`), `components/job-board.tsx` or `app/triage/page.tsx` (one `<p data-gate>` under the list)

**Interfaces:**
- Consumes: `keySlotState` (Task 5a), `GATE_LINE`, `PLAN_NAME`, `unlockUrl` (Task 1), `lanesAllowed` (Task 1).
- Markers the smoke greps for: `input[name=gigos-key]`, `button[data-action="check-key"]`, `button[data-action="save-key"]`, `p[data-gate]` (Discover), `[data-lane-waiting]` on Market-card lanes past the limit, `a[data-unlock]` anywhere the gate line links. Step 5 shows `Free: 1 lane, 10 gigs per lane` or `GigOS Pro until <date>`; "Check" calls `GET /api/setup/key?check=1`; Save posts `POST /api/setup/key`. Step 1 greys "Add a lane instead" (`aria-disabled`) and shows the line when Free with one lane already. Everything disabled in the demo as before. With the switch off none of these markers render.

- [ ] **Step 1: Implement.** (Client state only; verified by HTTP smoke, no unit test.)
- [ ] **Step 2: Verify** — `npx tsc --noEmit` → 0. Switch off (`npm run dev` against the try profile): `curl -s localhost:3313/setup | grep -c 'gigos-key'` → 0, `curl -s localhost:3313/triage | grep -c 'data-gate'` → 0. Switch on (`GIGOS_UNLOCK_URL=https://x/unlock`): `/setup?step=key` has `gigos-key` → 1; `/triage` has `data-gate` → 1 and `data-unlock` ≥ 1; with a two-lane try profile the Market card has `data-lane-waiting` → 1. Walk once in the browser: Key step → paste `gk_` + 32 chars → Check → "not accepted" / Save writes `.env.local` (try path via `GIGOS_ENV_FILE`).
- [ ] **Step 3: Commit** — `git commit -am "The gate in the app: Key step, greyed lanes, one line on Discover and the Market card"`

### Task 6: Post 2's line, env docs, Phase 1 gate

**Files:**
- Modify: `launch/LINKEDIN-POSTS.md` (Post 2: after "No account. No server of mine. No API key." add one sentence: `A paid tier for more lanes is coming; the free skill stays free and local.`), `.env.example` (local group: `# GIGOS_KEY=` with one comment line; `# GIGOS_SERVICE_URL=` override), `launch/LAUNCH-CHECKLIST.md` (a "First run + plan rules (switch off)" block), `EVOLUTION.md`

- [ ] **Step 1: Write the doc changes.**
- [ ] **Step 2: Gate** — `npx tsc --noEmit` → 0 · `npx vitest run` → green · the Global Constraint grep empty · fresh run: `D=$(mktemp -d); GIGOS_PROFILE=$D/p.json DATABASE_URL=file:$D/g.db npm run setup -- --lane copywriting --trends "Copywriting,Article Writing,Content Writing" --yes --fetch` prints the lane line with `N fetched, K kept` and no gate line · `npm run demo:seed` prints the Shopify line; `shasum gigos.profile.json` unchanged · `npm run demo` then `curl -s -o /dev/null -w '%{http_code}\n' localhost:3314/triage` → 200 (no redirect in demo) and `curl -s localhost:3314/triage | grep -c data-gate` → 0 · with your own real profile untouched, `npm run dev` on :3313 shows no redirect (you have a lane).
- [ ] **Step 3: Commit** — `git commit -am "docs: Phase 1 gate; Post 2 says a paid tier is coming"` then push `launch/linkedin-prep`.

---

## Phase 2 — The license service, Stripe, legal pages, the switch (after the launch)

Gate at the end of Task 13. Tasks 8–12 are unit-tested against in-memory doubles and need none of Pranav's accounts; Task 13 needs all of them.

### Task 7: What only Pranav can provide (checklist, no code)

- [ ] A domain for the service and the checkout (the value of `UNLOCK_URL` and `SERVICE_URL` in Task 13).
- [ ] A Stripe account with Stripe Tax activated, a Product "GigOS Pro" with one recurring Price in test mode and later in live mode → `STRIPE_PRICE_ID`; a restricted API key → `STRIPE_SECRET_KEY`; the Stripe CLI installed for `stripe listen` (test webhooks) → `STRIPE_WEBHOOK_SECRET`.
- [ ] A Postgres database: load the `vercel:marketplace` skill, run its discover step, pick Neon or Supabase → `SERVICE_DATABASE_URL`.
- [ ] A Vercel project for the service with `GIGOS_ROLE=service` and the env group from Task 12; the Stripe webhook endpoint pointed at it after the first deploy.
- [ ] Operator details for the legal pages: name, address, email, VAT id (`LEGAL_OPERATOR_*`).
- [ ] In the Stripe dashboard: the customer portal enabled and its link included in receipt emails (that is how a subscriber cancels; the app has no manage page).
- [ ] In the Stripe dashboard: the Terms of Service URL (`<service>/legal/terms`) and Privacy URL set under Settings → Public details — Checkout requires agreement to the terms (`consent_collection`) and fails without that URL.
- [ ] A number for the key-record deletion grace period after a subscription ends (the privacy draft says "a grace period"), and a lawyer's pass over the three legal drafts (the legal-compliance agent's flags are in the ledger and the final report).
- [ ] A re-read of https://www.freelancer.com/about/apiterms before the switch flips.

### Task 8: The service role: bare document, routing, 404s

**Files:**
- Create: `lib/role.ts`, `components/app-document.tsx` (the current layout body: fonts, AppShell, Toaster, providers, `getNavCounts`, `readProfileSafe`), `components/service-document.tsx` (fonts + globals + children, no DB, no profile)
- Modify: `app/layout.tsx`, `proxy.ts`
- Test: `lib/__tests__/role.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // lib/role.ts
  export function isService(env: Env = process.env): boolean;             // env.GIGOS_ROLE === "service"
  export function serviceRoute(pathname: string): boolean;                // startsWith "/unlock" | "/legal" | "/api/license/" | "/api/stripe/"
  export function serviceRedirect(pathname: string, service: boolean): string | null;  // service && !serviceRoute(pathname) && !/\.[a-z0-9]+$/i.test(pathname) && !pathname.startsWith("/_next/") → "/unlock"; else null
  export function notInThisRole(): Response;                              // Response.json({ ok: false, error: "Not available in this deployment." }, { status: 404 })
  ```
- `app/layout.tsx`: `isService() ? <ServiceDocument>{children}</ServiceDocument> : <AppDocument>{children}</AppDocument>` where `AppDocument` is loaded with `const { AppDocument } = await import("@/components/app-document")` inside the non-service branch so `lib/db` is never imported under the service role. `proxy.ts`: when `isService()`, apply `serviceRedirect` before anything else and skip the first-run check. Every service route/page (Tasks 10–12) starts with `if (!isService()) return notInThisRole()` (pages: `notFound()`).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { isService, serviceRedirect, serviceRoute } from "../role";

describe("service role", () => {
  it("reads the env and knows its routes", () => {
    expect(isService({})).toBe(false);
    expect(isService({ GIGOS_ROLE: "service" })).toBe(true);
    expect(["/unlock", "/unlock/success", "/legal/terms", "/api/license/key", "/api/stripe/webhook"].every(serviceRoute)).toBe(true);
    expect(["/", "/triage", "/api/setup/profile"].some(serviceRoute)).toBe(false);
  });
  it("sends everything else to /unlock under the service role only", () => {
    expect(serviceRedirect("/triage", true)).toBe("/unlock");
    expect(serviceRedirect("/", true)).toBe("/unlock");
    expect(serviceRedirect("/unlock/success", true)).toBeNull();
    expect(serviceRedirect("/favicon.ico", true)).toBeNull();
    expect(serviceRedirect("/triage", false)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement** (read `layout.md` and `proxy.md` first).
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0; smoke: `GIGOS_ROLE=service npx next dev --port 3316` → `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' localhost:3316/triage` → `307 …/unlock`; `curl -s -o /dev/null -w '%{http_code}\n' localhost:3316/api/setup/profile` → 307 too; and on the normal dev server `curl -s -o /dev/null -w '%{http_code}\n' localhost:3313/api/license/key` → 404 once Task 10 lands.
- [ ] **Step 5: Commit** — `git add lib/role.ts components/app-document.tsx components/service-document.tsx app/layout.tsx proxy.ts lib/__tests__/role.test.ts && git commit -m "Add the service role: bare document, routing, nothing of the app reachable"`

### Task 9: Keys: format, store interface, Postgres schema and migrations

**Files:**
- Create: `lib/service/key-format.ts`, `lib/service/keys.ts`, `lib/service/schema.ts`, `lib/service/pg.ts`, `drizzle-service.config.ts`, `scripts/service-migrate.ts`
- Modify: `package.json` (deps `postgres`, dev `drizzle-kit` already present; scripts `service:generate`, `service:migrate`)
- Test: `lib/__tests__/keys.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // lib/service/key-format.ts
  export function newKey(random: (n: number) => Uint8Array = crypto.getRandomValues.bind(crypto)): string;  // "gk_" + 32 base62 chars
  export { KEY_RE } from "../license";
  // lib/service/keys.ts
  export type KeyStatus = "active" | "past_due" | "canceled";
  export interface LicenseKey { key: string; email: string; company: string | null; vatId: string | null; stripeCustomerId: string; stripeSubscriptionId: string; status: KeyStatus; renewsAt: Date | null; createdAt: Date; updatedAt: Date }
  export interface IssueInput { email: string; company?: string | null; vatId?: string | null; stripeCustomerId: string; stripeSubscriptionId: string; renewsAt?: Date | null; status?: KeyStatus }
  export interface KeysStore {
    byKey(key: string): Promise<LicenseKey | null>;
    bySubscription(subscriptionId: string): Promise<LicenseKey | null>;
    issue(input: IssueInput, key?: string): Promise<LicenseKey>;         // idempotent: an existing row for the subscription is returned unchanged
    setStatus(subscriptionId: string, status: KeyStatus, renewsAt?: Date | null): Promise<LicenseKey | null>;
  }
  export class MemoryKeysStore implements KeysStore { constructor(seed?: LicenseKey[]) }
  export function stripeStatusToKeyStatus(s: string): KeyStatus;  // trialing|active → active; past_due|unpaid|incomplete → past_due; canceled|incomplete_expired|anything else → canceled
  // lib/service/pg.ts
  export function pgKeysStore(url: string): KeysStore;            // drizzle-orm/postgres-js over `postgres(url)`; the only file that imports `postgres`
  // lib/service/schema.ts — pgTable("license_keys", { key text pk, email, company, vat_id, stripe_customer_id, stripe_subscription_id unique, status, renews_at timestamptz, created_at, updated_at })
  ```

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { KEY_RE, newKey } from "../service/key-format";
import { MemoryKeysStore, stripeStatusToKeyStatus } from "../service/keys";

describe("keys", () => {
  it("newKey has the format and does not repeat", () => {
    const a = newKey(), b = newKey();
    expect(a).toMatch(KEY_RE); expect(b).toMatch(KEY_RE); expect(a).not.toBe(b);
  });
  it("maps Stripe statuses onto three", () => {
    expect(["trialing", "active"].map(stripeStatusToKeyStatus)).toEqual(["active", "active"]);
    expect(["past_due", "unpaid", "incomplete"].map(stripeStatusToKeyStatus)).toEqual(["past_due", "past_due", "past_due"]);
    expect(["canceled", "incomplete_expired", "weird"].map(stripeStatusToKeyStatus)).toEqual(["canceled", "canceled", "canceled"]);
  });
  it("issue is idempotent per subscription and setStatus mirrors", async () => {
    const store = new MemoryKeysStore();
    const k1 = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
    const k2 = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1" });
    expect(k2.key).toBe(k1.key);
    expect(k1.status).toBe("active");
    expect(await store.byKey(k1.key)).toEqual(k1);
    expect(await store.byKey("gk_nope")).toBeNull();
    const c = await store.setStatus("sub_1", "canceled");
    expect(c?.status).toBe("canceled");
    expect(await store.setStatus("sub_9", "active")).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement**; `npm i postgres`; `drizzle-service.config.ts` (dialect postgresql, schema `lib/service/schema.ts`, out `drizzle-service`, url from `SERVICE_DATABASE_URL`); `npm run service:generate` once to write `drizzle-service/0000_*.sql`; `scripts/service-migrate.ts` applies it with `drizzle-orm/postgres-js/migrator`.
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0; `npx vitest run` green.
- [ ] **Step 5: Commit** — `git add lib/service package.json package-lock.json drizzle-service drizzle-service.config.ts scripts/service-migrate.ts lib/__tests__/keys.test.ts && git commit -m "Keys: format, store interface with an in-memory double, Postgres schema and migrations"`

### Task 10: The license endpoint

**Files:**
- Create: `lib/service/license-route.ts`, `app/api/license/key/route.ts`, `lib/service/store.ts`
- Test: `lib/__tests__/license-route.test.ts`

**Interfaces:**
- Consumes: `KeysStore`, `MemoryKeysStore` (Task 9); `isService`, `notInThisRole` (Task 8).
- Produces:
  ```ts
  // lib/service/store.ts
  export function keysStore(): KeysStore;   // cached pgKeysStore(process.env.SERVICE_DATABASE_URL) ; throws Error("SERVICE_DATABASE_URL is not set") otherwise
  // lib/service/license-route.ts
  export async function handleLicenseKey(request: Request, store: KeysStore): Promise<Response>;
  //   no/invalid Bearer or unknown key → 401 { ok: false, error: "Unknown key." }
  //   found → 200 { ok: true, status, renewsAt: iso | null } ; store throws → 503 { ok: false, error: "License service unavailable." } ; always Cache-Control: no-store
  ```
- Route: `export async function GET(request) { if (!isService()) return notInThisRole(); return handleLicenseKey(request, keysStore()); }`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { MemoryKeysStore } from "../service/keys";
import { handleLicenseKey } from "../service/license-route";

const req = (auth?: string) => new Request("http://svc/api/license/key", { headers: auth ? { authorization: auth } : {} });

describe("GET /api/license/key", () => {
  it("answers 200 for a known key, 401 otherwise, 503 when the store fails", async () => {
    const store = new MemoryKeysStore();
    const k = await store.issue({ email: "a@b.c", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", renewsAt: new Date("2027-01-22T00:00:00Z") });
    const ok = await handleLicenseKey(req(`Bearer ${k.key}`), store);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(await ok.json()).toEqual({ ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" });
    expect((await handleLicenseKey(req(), store)).status).toBe(401);
    expect((await handleLicenseKey(req("Bearer gk_nope"), store)).status).toBe(401);
    const broken = { ...store, byKey: async () => { throw new Error("db down"); } } as unknown as MemoryKeysStore;
    expect((await handleLicenseKey(req(`Bearer ${k.key}`), broken)).status).toBe(503);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement** (read the route-handlers doc).
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** — `git add lib/service/license-route.ts lib/service/store.ts app/api/license lib/__tests__/license-route.test.ts && git commit -m "License endpoint: is this key active"`

### Task 11: Stripe: checkout, webhook, success and recover pages

**Files:**
- Create: `lib/service/stripe.ts` (interface + types), `lib/service/stripe-real.ts`, `lib/service/events.ts`, `lib/service/checkout.ts`, `app/api/stripe/checkout/route.ts`, `app/api/stripe/webhook/route.ts`, `app/unlock/page.tsx`, `app/unlock/success/page.tsx`, `app/unlock/recover/page.tsx`
- Modify: `package.json` (dep `stripe`)
- Test: `lib/__tests__/stripe-flow.test.ts`

**Interfaces:**
- Consumes: `KeysStore`, `stripeStatusToKeyStatus` (Task 9); `isService`, `notInThisRole` (Task 8); `PLAN_NAME` (Task 1).
- Produces:
  ```ts
  // lib/service/stripe.ts
  export interface PriceInfo { amount: number; currency: string; interval: "month" | "year"; productName: string }
  export interface CheckoutInfo { sessionId: string; email: string; company: string | null; vatId: string | null; customerId: string; subscriptionId: string; subscriptionStatus: string; renewsAt: Date | null }
  export interface StripeEventLike { id: string; type: string; data: { object: Record<string, unknown> } }
  export interface StripeGateway {
    retrievePrice(): Promise<PriceInfo>;
    createCheckoutSession(input: { successUrl: string; cancelUrl: string }): Promise<{ url: string }>;   // mode subscription, automatic_tax enabled, tax_id_collection enabled, billing_address_collection required
    retrieveCheckoutSession(id: string): Promise<CheckoutInfo | null>;      // expands subscription + customer; null when unknown or unpaid
    constructEvent(rawBody: string, signature: string): StripeEventLike;    // throws on a bad signature
    setSubscriptionKey(subscriptionId: string, key: string): Promise<void>; // metadata.gigos_key
  }
  export class FakeStripeGateway implements StripeGateway { sessions: Map<string, CheckoutInfo>; metadata: Record<string, string>; price: PriceInfo }  // test double, lives in lib/service/stripe.ts
  // lib/service/stripe-real.ts
  export function realStripe(env?: Env): StripeGateway;   // the only file importing `stripe`; needs STRIPE_SECRET_KEY, STRIPE_PRICE_ID, STRIPE_WEBHOOK_SECRET
  // lib/service/checkout.ts
  export async function issueForSession(info: CheckoutInfo, store: KeysStore, gateway: StripeGateway): Promise<LicenseKey>;  // store.issue (idempotent) with stripeStatusToKeyStatus(info.subscriptionStatus); then gateway.setSubscriptionKey
  // lib/service/events.ts
  export async function applyEvent(event: StripeEventLike, store: KeysStore, gateway: StripeGateway): Promise<{ handled: boolean; action: string }>;
  //   checkout.session.completed → gateway.retrieveCheckoutSession(object.id) → issueForSession → "issued"
  //   customer.subscription.updated → store.setStatus(object.id, stripeStatusToKeyStatus(object.status), renewsAt from object.current_period_end) → "status:<s>" (or "ignored" when no row)
  //   customer.subscription.deleted → setStatus canceled → "canceled"
  //   invoice.payment_failed → setStatus(object.subscription, "past_due") → "past_due"
  //   anything else → { handled: false, action: "ignored" }
  ```
- Routes: `POST /api/stripe/checkout` → `303` to the session url (`successUrl` = `${NEXT_PUBLIC_SITE_URL}/unlock/success?session_id={CHECKOUT_SESSION_ID}`); `POST /api/stripe/webhook` → raw body via `request.text()`, `constructEvent`, `applyEvent`, `200 { received: true, action }`; bad signature → `400`. Pages use `ServiceDocument` styling (light/gold tokens, no shell): `/unlock` shows `PLAN_NAME`, the price from `retrievePrice()` formatted with `Intl.NumberFormat`, three lines (unlimited lanes · up to 50 gigs per lane per fetch · the same local app, nothing else changes), "Business use only", a `<form method="post" action="/api/stripe/checkout">` with one button, and links to the three legal pages; when Stripe is not configured it shows "Checkout is not available right now." `/unlock/success?session_id=` → `retrieveCheckoutSession` → `issueForSession` → shows the key once in a `<code data-key>` with `npm run setup -- --key <key>` and "Setup → Key"; unknown session → "We couldn't find that checkout." `/unlock/recover?session_id=` → same lookup without issuing when missing, plus "Lost it? Reply to your Stripe receipt."

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { issueForSession } from "../service/checkout";
import { applyEvent } from "../service/events";
import { MemoryKeysStore } from "../service/keys";
import { FakeStripeGateway, type CheckoutInfo } from "../service/stripe";

const info: CheckoutInfo = { sessionId: "cs_1", email: "a@b.c", company: "A GmbH", vatId: "DE123", customerId: "cus_1", subscriptionId: "sub_1", subscriptionStatus: "active", renewsAt: new Date("2027-01-22T00:00:00Z") };
const ev = (type: string, object: Record<string, unknown>) => ({ id: `evt_${type}`, type, data: { object } });

describe("the Stripe flow", () => {
  it("issues one key per subscription and writes it into Stripe metadata", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    const k1 = await issueForSession(info, store, gw);
    const k2 = await issueForSession(info, store, gw);
    expect(k2.key).toBe(k1.key);
    expect(gw.metadata.sub_1).toBe(k1.key);
    expect(k1).toMatchObject({ email: "a@b.c", company: "A GmbH", vatId: "DE123", status: "active" });
  });
  it("replayed checkout issues one key", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    gw.sessions.set("cs_1", info);
    expect(await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw)).toEqual({ handled: true, action: "issued" });
    await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw);
    expect((await store.bySubscription("sub_1"))).not.toBeNull();
    expect(gw.sessions.size).toBe(1);
  });
  it("mirrors status changes and payment failures", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    gw.sessions.set("cs_1", info);
    await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw);
    expect((await applyEvent(ev("invoice.payment_failed", { subscription: "sub_1" }), store, gw)).action).toBe("past_due");
    expect((await store.bySubscription("sub_1"))?.status).toBe("past_due");
    expect((await applyEvent(ev("customer.subscription.updated", { id: "sub_1", status: "active", current_period_end: 1800000000 }), store, gw)).action).toBe("status:active");
    expect((await store.bySubscription("sub_1"))?.renewsAt?.toISOString()).toBe("2027-01-15T08:00:00.000Z");
    expect((await applyEvent(ev("customer.subscription.deleted", { id: "sub_1" }), store, gw)).action).toBe("canceled");
    expect((await applyEvent(ev("charge.refunded", {}), store, gw))).toEqual({ handled: false, action: "ignored" });
  });
  it("late checkout after cancel stays canceled", async () => {
    const store = new MemoryKeysStore(), gw = new FakeStripeGateway();
    gw.sessions.set("cs_1", { ...info, subscriptionStatus: "canceled" });
    expect((await applyEvent(ev("customer.subscription.deleted", { id: "sub_1" }), store, gw)).action).toBe("ignored");
    await applyEvent(ev("checkout.session.completed", { id: "cs_1" }), store, gw);
    expect((await store.bySubscription("sub_1"))?.status).toBe("canceled");
  });
});
```

- [ ] **Step 2: Run to verify it fails** — FAIL.
- [ ] **Step 3: Implement** the gateway interface and fake, the real gateway (`npm i stripe`; read Stripe's Checkout Session and webhook docs for the exact parameter names before writing `stripe-real.ts`), the pure flow modules, the two routes and the three pages (read the route-handlers and page docs).
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit` → 0; `npx vitest run` green.
- [ ] **Step 5: Commit** — `git add lib/service app/api/stripe app/unlock package.json package-lock.json lib/__tests__/stripe-flow.test.ts && git commit -m "Stripe checkout, webhook state machine, success and recover pages"`

### Task 12: Legal pages and the env documentation

**Files:**
- Create: `app/legal/impressum/page.tsx`, `app/legal/privacy/page.tsx`, `app/legal/terms/page.tsx`, `lib/service/legal.ts` (`operator()` reading `LEGAL_OPERATOR_NAME`, `_ADDRESS`, `_EMAIL`, `_VAT_ID`; a missing value renders "(to be filled)" so a half-configured deploy is visible, never blank)
- Modify: `.env.example` (service group with every variable from the spec and one comment each), `app/unlock/page.tsx` (footer links)

- [ ] **Step 1: Draft the texts.** Dispatch the `legal-compliance` agent with: operator = Pranav Patil, Berlin; product = GigOS Pro, a subscription key for a locally run app; B2B only; what the service stores (the spec's privacy paragraph); payment and cancellation via Stripe; German law; English texts marked "draft for review, not legal advice". Put its drafts into the three pages as JSX; keep the operator fields from `operator()`.
- [ ] **Step 2: Verify** — `GIGOS_ROLE=service npx next dev --port 3316` → the three pages answer 200, show the operator values from the env and "(to be filled)" when unset; `/unlock` links to them; `npx tsc --noEmit` → 0.
- [ ] **Step 3: Commit** — `git add app/legal lib/service/legal.ts .env.example app/unlock/page.tsx && git commit -m "Legal pages for the service (drafts for review) and the env groups"`

### Task 13: Phase 2 gate, the switch, docs, deploy

- [ ] **Local end-to-end** (needs Task 7's test-mode values in `.env.local`): `GIGOS_ROLE=service npx next dev --port 3316`; `stripe listen --forward-to localhost:3316/api/stripe/webhook`; open `http://localhost:3316/unlock` in the browser, check the price shows, subscribe with Stripe's test card `4242 4242 4242 4242`, a VAT id from Stripe's test list, land on `/unlock/success` with a `gk_` key; `stripe listen` shows `checkout.session.completed` → 200. Then on the app side: `GIGOS_UNLOCK_URL=http://localhost:3316/unlock GIGOS_SERVICE_URL=http://localhost:3316 GIGOS_PROFILE=<try> DATABASE_URL=<try.db> GIGOS_ENV_FILE=<try .env> npm run setup -- --key <that key>` → `Key saved · GigOS Pro active until <date>`; `… --lane wordpress --trends … --yes --add` succeeds; `… npx tsx scripts/fetch-live-gigs.ts` prints two lanes with `kept` up to 50; cancel the subscription in the Stripe test dashboard → `stripe listen` shows `customer.subscription.deleted` → `… npm run setup -- --key <key>` says `not accepted: subscription canceled`.
- [ ] **Flip the switch**: set `UNLOCK_URL` and `SERVICE_URL` in `lib/pro.ts` to the real domain; `npx vitest run` still green (tests pass env overrides, never the constants).
- [ ] **Docs**: README ("GigOS Pro" paragraph after "Your lanes": what is free, what the key buys, the privacy sentence from the spec, the checkout link), `skills/gigos/SKILL.md` (a "Pro key" row and the rule that the skill never buys or enters a key for the user), `launch/LINKEDIN-POSTS.md` (replace Post 2's "coming" line with the Pro paragraph in the first comment, not the body), `launch/LAUNCH-CHECKLIST.md`, `EVOLUTION.md`.
- [ ] **Gate**: `npx tsc --noEmit` → 0 · `npx vitest run` → green · the Global Constraint grep empty · `npm run demo`: `/setup` read-only with a disabled key field, `/triage` shows the gate line once · the real app with Pranav's own key is Pro.
- [ ] **Deploy** the service: `vercel` (preview) from the repo with the service env; verify `/unlock`, `/api/license/key` (401 for a made-up key) on the preview URL; point the Stripe webhook at it; then, with Pranav's explicit OK, `ALLOW_PROD=1 vercel --prod` and switch Stripe to live mode keys in the Vercel env.
- [ ] **Commit** — `git commit -am "GigOS Pro is live: switch on, docs, service deployed"` and push.
