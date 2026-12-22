/**
 * The key slot both doors share: what the plan is right now, saving or
 * removing the key in `.env.local`, and the one rule about lanes a Free
 * machine may not pass.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { envFile, upsertEnvLine } from "./env-file";
import { checkLicense, clearLicenseCache, KEY_RE, licenseFile, readLicenseCache, verdictFrom, type LicenseStatus } from "./license";
import { planFor, type Plan, type PlanTier } from "./plan";
import { GATE_LINE, proLive, serviceUrl, unlockUrl, type Env } from "./pro";

export interface KeySlotState {
  /** Is there somewhere to buy a key yet? */
  live: boolean;
  tier: PlanTier;
  reason: string | null;
  status: LicenseStatus | null;
  renewsAt: string | null;
  hasKey: boolean;
  unlockUrl: string;
}

/** `check`: "never" for page renders, "stale" (default) re-checks only a stale cache, "force" always asks. */
export async function keySlotState(
  env: Env = process.env,
  opts: { fetchImpl?: typeof fetch; now?: Date; force?: boolean; check?: "never" | "stale" | "force"; file?: string } = {},
): Promise<KeySlotState> {
  const key = env.GIGOS_KEY;
  if (!proLive(env)) {
    return { live: false, tier: "pro", reason: null, status: null, renewsAt: null, hasKey: !!key, unlockUrl: "" };
  }
  const now = opts.now ?? new Date();
  const file = opts.file ?? licenseFile(env);
  let cache = readLicenseCache(file);
  let verdict = verdictFrom(key, cache, now);
  const base = serviceUrl(env);
  const mode = opts.force ? "force" : (opts.check ?? "stale");
  const shouldCheck = mode === "force" || (mode === "stale" && verdict.needsCheck);
  if (key && base && KEY_RE.test(key) && shouldCheck) {
    const fresh = await checkLicense(key, { serviceUrl: base, fetchImpl: opts.fetchImpl, now, file });
    if (fresh) {
      cache = fresh;
      verdict = verdictFrom(key, cache, now);
    }
  }
  const { plan, reason } = planFor(true, { tier: verdict.tier, reason: verdict.reason });
  const own = cache && cache.key === key ? cache : null;
  return {
    live: true,
    tier: plan.tier,
    reason,
    status: own?.status ?? null,
    renewsAt: own?.renewsAt ?? null,
    hasKey: !!key,
    unlockUrl: unlockUrl(env),
  };
}

/** Write (or, with null / "", remove) the key in `.env.local`, then check it. */
export async function saveKey(
  key: string | null,
  env: Env = process.env,
  opts: { fetchImpl?: typeof fetch; now?: Date; envFilePath?: string; licenseFile?: string } = {},
): Promise<KeySlotState> {
  const envPath = opts.envFilePath ?? envFile(env);
  const file = opts.licenseFile ?? licenseFile(env);
  const trimmed = key?.trim() ?? "";
  // A key in a sibling `.env` would come back on restart (Next and the scripts read it too).
  const dotEnv = path.join(path.dirname(envPath), ".env");
  const forgetSibling = () => existsSync(dotEnv) && upsertEnvLine(dotEnv, "GIGOS_KEY", null);
  if (!trimmed) {
    upsertEnvLine(envPath, "GIGOS_KEY", null);
    forgetSibling();
    delete env.GIGOS_KEY;
    clearLicenseCache(file);
    return keySlotState(env, { fetchImpl: opts.fetchImpl, now: opts.now, file });
  }
  if (!KEY_RE.test(trimmed)) throw new Error("That is not a GigOS key (gk_ + 32 characters)");
  upsertEnvLine(envPath, "GIGOS_KEY", trimmed);
  forgetSibling();
  env.GIGOS_KEY = trimmed;
  // Keep the cache (and its grace) when the same key is saved again; a new key starts over.
  const previous = readLicenseCache(file);
  if (previous && previous.key !== trimmed) clearLicenseCache(file);
  return keySlotState(env, { fetchImpl: opts.fetchImpl, now: opts.now, force: true, file });
}

/** The gate line when a save would grow the lane count past the plan; null otherwise. */
export function laneLimitError(plan: Plan, prevLanes: number, nextLanes: number): string | null {
  if (nextLanes <= prevLanes) return null;
  if (plan.maxLanes === null) return null;
  return nextLanes > plan.maxLanes ? GATE_LINE : null;
}
