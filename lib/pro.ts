/**
 * The Pro switch and its copy, in one place.
 *
 * `UNLOCK_URL` is empty until the license service is live; while it is
 * empty the app behaves exactly as it did before Pro existed (every lane,
 * 10 gigs per lane, no gate anywhere). Setting it turns the tier on
 * everywhere at once. `GIGOS_UNLOCK_URL` / `GIGOS_SERVICE_URL` override the
 * constants for tests and for trying the tier before it is live.
 */

export const UNLOCK_URL = "";
export const SERVICE_URL = "";
export const PLAN_NAME = "GigOS Pro";
export const GATE_LINE = "10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key.";

export type Env = Record<string, string | undefined>;

const trimSlash = (u: string): string => u.replace(/\/+$/, "");

export function unlockUrl(env: Env = process.env): string {
  return env.GIGOS_UNLOCK_URL ?? UNLOCK_URL;
}

export function serviceUrl(env: Env = process.env): string {
  return trimSlash(env.GIGOS_SERVICE_URL ?? SERVICE_URL);
}

/** True once there is somewhere to buy a key. */
export function proLive(env: Env = process.env): boolean {
  return unlockUrl(env) !== "";
}
