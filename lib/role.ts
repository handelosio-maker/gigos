/**
 * One codebase, two roles. Every local install runs the app. The same code
 * deployed with `GIGOS_ROLE=service` runs only the license service: the
 * unlock and legal pages, the key check, the Stripe routes. Under that role
 * nothing of the app is reachable, and under the app role the service
 * routes answer 404.
 */

import type { Env } from "./pro";

export function isService(env: Env = process.env): boolean {
  return env.GIGOS_ROLE === "service";
}

const SERVICE_PREFIXES = ["/unlock", "/legal", "/api/license/", "/api/stripe/"];
/** A file at the site root (favicon.ico, robots.txt), not a dotted segment deeper in the app. */
const ROOT_FILE_RE = /^\/[^/]+\.[a-z0-9]+$/i;

export function serviceRoute(pathname: string): boolean {
  return SERVICE_PREFIXES.some((p) => pathname.startsWith(p));
}

/** Under the service role, every path that is not the service's own goes to /unlock. */
export function serviceRedirect(pathname: string, service: boolean): string | null {
  if (!service) return null;
  if (serviceRoute(pathname) || pathname.startsWith("/_next/") || ROOT_FILE_RE.test(pathname)) return null;
  return "/unlock";
}

/** The answer of a service route on an app install, and of an app route on the service. */
export function notInThisRole(): Response {
  return Response.json({ ok: false, error: "Not available in this deployment." }, { status: 404 });
}
