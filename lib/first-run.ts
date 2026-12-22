/**
 * First run: a new user's first open goes to the lane question until a lane
 * is saved. Pure, so the proxy's decision is unit-tested; the proxy only
 * supplies the pathname, whether a lane exists, and the mode.
 */

export const FIRST_RUN_PATH = "/setup?first=1";

const LEFT_ALONE = ["/setup", "/api/", "/_next/", "/unlock", "/legal"];
const FILE_RE = /\.[a-z0-9]+$/i;

export function firstRunRedirect(
  pathname: string,
  hasLane: boolean,
  ctx: { demo: boolean; service: boolean },
): string | null {
  if (hasLane || ctx.demo || ctx.service) return null;
  const path = pathname.split("?")[0];
  if (LEFT_ALONE.some((p) => path.startsWith(p))) return null;
  if (FILE_RE.test(path)) return null;
  return FIRST_RUN_PATH;
}
