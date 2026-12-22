import { type NextRequest, NextResponse } from "next/server";
import { firstRunRedirect } from "@/lib/first-run";
import { laneState } from "@/lib/profile-cache";
import { isService, serviceRedirect } from "@/lib/role";

/**
 * Request hook (Next 16: middleware is "proxy", root proxy.ts — see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md).
 * Runs on the Node runtime, so it may read the profile file.
 *
 * 1. JOBDASH-003 §4 — HTTP Basic auth gate, active ONLY when BOTH
 *    BASIC_AUTH_USER and BASIC_AUTH_PASS are set (the Vercel deployment).
 * 0. Service role — every path that is not /unlock, /legal, /api/license or
 *    /api/stripe goes to /unlock.
 * 2. First run — with no lane saved, every page goes to the lane question
 *    (never the demo, the service role, a hosted build, /setup, /api or
 *    assets; an unreadable profile is not "no lane": the app keeps running).
 */
export function proxy(request: NextRequest) {
  // The service role serves only its own pages and routes; nothing of the app is reachable.
  if (isService()) {
    const toService = serviceRedirect(request.nextUrl.pathname, true);
    return toService ? NextResponse.redirect(new URL(toService, request.url)) : NextResponse.next();
  }

  const denied = basicAuthGate(request);
  if (denied) return denied;

  const to = firstRunRedirect(request.nextUrl.pathname, laneState() !== "none", {
    demo: process.env.GIGOS_DEMO === "1",
    service: process.env.GIGOS_ROLE === "service",
    hosted: !!process.env.VERCEL || process.env.SYNC_DISABLED === "1",
  });
  if (to) return NextResponse.redirect(new URL(to, request.url));

  return NextResponse.next();
}

function basicAuthGate(request: NextRequest): NextResponse | null {
  const user = process.env.BASIC_AUTH_USER;
  const pass = process.env.BASIC_AUTH_PASS;
  if (!user || !pass) return null;

  const header = request.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const sep = decoded.indexOf(":");
      if (sep !== -1 && decoded.slice(0, sep) === user && decoded.slice(sep + 1) === pass) return null;
    } catch {
      // malformed base64 → fall through to the 401 challenge
    }
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Gigos"' },
  });
}

// Static bundles and the favicon skip the proxy; /_next/image stays behind the
// Basic-auth gate on a hosted build (the first-run check skips /_next/ itself).
export const config = {
  matcher: ["/((?!_next/static|favicon.ico).*)"],
};
