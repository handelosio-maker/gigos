/**
 * Where Freelancer.com's public API lives. `GIGOS_FREELANCER_API` points the
 * fetch and the market at a local double in tests; nothing else ever
 * changes the host: every gig request goes from the user's machine to
 * Freelancer, on every plan.
 */

import type { Env } from "./pro";

export const FREELANCER_API = "https://www.freelancer.com/api";

export function freelancerApi(env: Env = process.env): string {
  return (env.GIGOS_FREELANCER_API ?? FREELANCER_API).replace(/\/+$/, "");
}
