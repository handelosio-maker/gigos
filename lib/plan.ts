/**
 * What a plan allows: how many lanes, how many gigs per lane per fetch.
 * Free and Pro are what the tier sells; LAUNCH is everyone's plan while the
 * switch is off (today's behaviour exactly, tier "pro" so no gate renders).
 */

export type PlanTier = "free" | "pro";

export interface Plan {
  tier: PlanTier;
  /** null = unlimited */
  maxLanes: number | null;
  perLane: number;
}

export const FREE: Plan = { tier: "free", maxLanes: 1, perLane: 10 };
export const PRO: Plan = { tier: "pro", maxLanes: null, perLane: 50 };
export const LAUNCH: Plan = { tier: "pro", maxLanes: null, perLane: 10 };

/** What the license cache (or the service) says about the user's key. */
export interface LicenseVerdict {
  tier: PlanTier;
  reason: string | null;
}

export interface PlanInForce {
  plan: Plan;
  reason: string | null;
}

export function planFor(live: boolean, verdict: LicenseVerdict | null): PlanInForce {
  if (!live) return { plan: LAUNCH, reason: null };
  if (verdict?.tier === "pro") return { plan: PRO, reason: null };
  return { plan: FREE, reason: verdict?.reason ?? "no key" };
}

export function lanesAllowed(plan: Plan, laneCount: number): number {
  return plan.maxLanes === null ? laneCount : Math.min(laneCount, plan.maxLanes);
}
