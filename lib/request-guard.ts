/**
 * Guard for the routes that write (the profile file, the database). GigOS is a
 * local server, but a page open in the same browser could still POST to it:
 * a `text/plain` POST needs no CORS preflight. So: JSON only (which forces a
 * preflight this server never answers), and no cross-site callers.
 * Plain clients with no Origin and no Sec-Fetch-Site (curl, scripts) pass.
 */

const refuse = (status: number, error: string): Response => Response.json({ ok: false, error }, { status });

export function rejectCrossSite(request: Request): Response | null {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    return refuse(415, "Send JSON: content-type application/json.");
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return refuse(403, "Cross-site requests are not allowed.");
  }
  const origin = request.headers.get("origin");
  if (origin) {
    const host = request.headers.get("host") ?? new URL(request.url).host;
    let originHost: string | null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (originHost !== host) return refuse(403, "Cross-site requests are not allowed.");
  }
  return null;
}
