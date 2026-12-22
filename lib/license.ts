/**
 * The GigOS Pro key on the user's machine: a small cache file that says
 * when the license service last confirmed it, and the one call that asks.
 *
 * A check is fresh for 24 hours. A key that was good within the last 7 days
 * still counts while the service is unreachable; after that the plan drops
 * to Free with a dated reason. No key means no call anywhere: a free
 * machine never contacts the service.
 */

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { planFor, type LicenseVerdict, type PlanInForce } from "./plan";
import { proLive, serviceUrl, type Env } from "./pro";

export type LicenseStatus = "active" | "past_due" | "canceled" | "unknown";

export interface LicenseCache {
  key: string;
  status: LicenseStatus;
  renewsAt: string | null;
  /** When the service last answered (200 or 401). */
  checkedAt: string;
  /** When an attempt last failed to reach the service, if after `checkedAt`. */
  failedAt?: string | null;
}

export const FRESH_MS = 24 * 3600_000;
export const GRACE_MS = 7 * 24 * 3600_000;
export const KEY_RE = /^gk_[0-9A-Za-z]{32}$/;

const STATUSES: LicenseStatus[] = ["active", "past_due", "canceled", "unknown"];
const isStatus = (v: unknown): v is LicenseStatus => typeof v === "string" && (STATUSES as string[]).includes(v);

export function licenseFile(env: Env = process.env): string {
  return env.GIGOS_LICENSE_FILE ?? path.join(process.cwd(), "gigos.license.json");
}

export function readLicenseCache(file: string = licenseFile()): LicenseCache | null {
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<LicenseCache>;
    if (typeof raw?.key !== "string" || !isStatus(raw.status) || typeof raw.checkedAt !== "string") return null;
    const cache: LicenseCache = { key: raw.key, status: raw.status, renewsAt: typeof raw.renewsAt === "string" ? raw.renewsAt : null, checkedAt: raw.checkedAt };
    if (typeof raw.failedAt === "string") cache.failedAt = raw.failedAt;
    return cache;
  } catch {
    return null;
  }
}

export function writeLicenseCache(cache: LicenseCache, file: string = licenseFile()): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(cache, null, 2)}\n`);
}

export function clearLicenseCache(file: string = licenseFile()): void {
  if (existsSync(file)) unlinkSync(file);
}

/** What the cache says about this key right now, and whether the service should be asked. */
export function verdictFrom(
  key: string | undefined,
  cache: LicenseCache | null,
  now: Date,
): LicenseVerdict & { needsCheck: boolean } {
  if (!key) return { tier: "free", reason: "no key", needsCheck: false };
  if (!KEY_RE.test(key)) return { tier: "free", reason: "key is not a GigOS key", needsCheck: false };
  if (!cache || cache.key !== key) return { tier: "free", reason: "key not checked yet", needsCheck: true };
  const checked = Date.parse(cache.checkedAt);
  const age = Number.isFinite(checked) ? now.getTime() - checked : Number.POSITIVE_INFINITY;
  if (cache.status === "active") {
    if (age <= FRESH_MS) return { tier: "pro", reason: null, needsCheck: false };
    // The grace clock runs only once an attempt has actually failed after the good check:
    // a page that never tried must not turn a paying user into a free one.
    const failed = cache.failedAt ? Date.parse(cache.failedAt) : Number.NaN;
    const failedSince = Number.isFinite(failed) && failed > checked;
    if (!failedSince || age <= GRACE_MS) return { tier: "pro", reason: null, needsCheck: true };
    return { tier: "free", reason: `couldn't reach the GigOS service since ${cache.checkedAt.slice(0, 10)}`, needsCheck: true };
  }
  const reason =
    cache.status === "past_due" ? "subscription payment is past due" : cache.status === "canceled" ? "subscription canceled" : "key not accepted";
  return { tier: "free", reason, needsCheck: age > FRESH_MS };
}

/** Ask the service once. 200 and 401 are answers (cached); anything else only records the failed attempt. */
export async function checkLicense(
  key: string,
  opts: { serviceUrl: string; fetchImpl?: typeof fetch; now?: Date; file?: string },
): Promise<LicenseCache | null> {
  const { serviceUrl: base, fetchImpl = fetch, now = new Date(), file = licenseFile() } = opts;
  try {
    const res = await fetchImpl(`${base}/api/license/key`, {
      headers: { authorization: `Bearer ${key}`, accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 200) {
      const body = (await res.json()) as { status?: unknown; renewsAt?: unknown };
      const cache: LicenseCache = {
        key,
        status: isStatus(body.status) ? body.status : "unknown",
        renewsAt: typeof body.renewsAt === "string" ? body.renewsAt : null,
        checkedAt: now.toISOString(),
      };
      writeLicenseCache(cache, file);
      return cache;
    }
    if (res.status === 401) {
      const cache: LicenseCache = { key, status: "unknown", renewsAt: null, checkedAt: now.toISOString() };
      writeLicenseCache(cache, file);
      return cache;
    }
    return recordFailure(key, now, file);
  } catch {
    return recordFailure(key, now, file);
  }
}

function recordFailure(key: string, now: Date, file: string): null {
  const cache = readLicenseCache(file);
  if (cache && cache.key === key) writeLicenseCache({ ...cache, failedAt: now.toISOString() }, file);
  return null;
}

const inFlight = new Map<string, Promise<void>>();

/**
 * For page renders: never block, never call the service when the cache is
 * fresh; when it is stale, check once in the background so the next render
 * is right. Concurrent renders share one check.
 */
export function refreshLicenseIfStale(
  env: Env = process.env,
  opts: { fetchImpl?: typeof fetch; now?: Date; file?: string } = {},
): Promise<void> {
  const key = env.GIGOS_KEY;
  const base = serviceUrl(env);
  if (!proLive(env) || !key || !base || !KEY_RE.test(key)) return Promise.resolve();
  const file = opts.file ?? licenseFile(env);
  const now = opts.now ?? new Date();
  if (!verdictFrom(key, readLicenseCache(file), now).needsCheck) return Promise.resolve();
  const running = inFlight.get(key);
  if (running) return running;
  const job = checkLicense(key, { serviceUrl: base, fetchImpl: opts.fetchImpl, now, file })
    .then(() => undefined)
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

/** The verdict for a key: from the cache when fresh, after one check when not. */
export async function licenseVerdict(opts: {
  key?: string;
  serviceUrl: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  file?: string;
}): Promise<LicenseVerdict> {
  const { key, serviceUrl: base, fetchImpl, now = new Date(), file = licenseFile() } = opts;
  let verdict = verdictFrom(key, readLicenseCache(file), now);
  if (verdict.needsCheck && key && base) {
    const fresh = await checkLicense(key, { serviceUrl: base, fetchImpl, now, file });
    if (fresh) verdict = verdictFrom(key, fresh, now);
  }
  return { tier: verdict.tier, reason: verdict.reason };
}

/** The plan from the cache alone, for page renders: never calls the service. */
export function resolvePlanOffline(env: Env = process.env, opts: { now?: Date; file?: string } = {}): PlanInForce {
  if (!proLive(env)) return planFor(false, null);
  const v = verdictFrom(env.GIGOS_KEY, readLicenseCache(opts.file ?? licenseFile(env)), opts.now ?? new Date());
  return planFor(true, { tier: v.tier, reason: v.reason });
}

/** The plan in force on this machine. No I/O at all while the switch is off. */
export async function resolvePlan(
  env: Env = process.env,
  opts: { fetchImpl?: typeof fetch; now?: Date; file?: string } = {},
): Promise<PlanInForce> {
  if (!proLive(env)) return planFor(false, null);
  const verdict = await licenseVerdict({ key: env.GIGOS_KEY, serviceUrl: serviceUrl(env), ...opts });
  return planFor(true, verdict);
}
