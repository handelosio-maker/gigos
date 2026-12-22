import { type NextRequest, NextResponse } from "next/server";
import { firstRunRedirect } from "@/lib/first-run";
import { hasLaneCached } from "@/lib/profile-cache";

/**
 * Request hook (Next 16: middleware is "proxy", root proxy.ts — see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md).
 * Runs on the Node runtime, so it may read the profile file.
 *
 * 1. JOBDASH-003 §4 — HTTP Basic auth gate, active ONLY when BOTH
 *    BASIC_AUTH_USER and BASIC_AUTH_PASS are set (the Vercel deployment).
 * 2. First run — with no lane saved, every page goes to the lane question
 *    (never the demo, never the service role, never /setup, /api or assets).
 */
export function proxy(request: NextRequest) {
  const denied = basicAuthGate(request);
  if (denied) return denied;

  const to = firstRunRedirect(request.nextUrl.pathname, hasLaneCached(), {
    demo: process.env.GIGOS_DEMO === "1",
    service: process.env.GIGOS_ROLE === "service",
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
