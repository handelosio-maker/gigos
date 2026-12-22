import { handleLicenseKey } from "@/lib/service/license-route";
import { keysStore } from "@/lib/service/store";
import { isService, notInThisRole } from "@/lib/role";

/**
 * GET /api/license/key · Authorization: Bearer gk_… → { ok, status, renewsAt }.
 * Service role only; an app install answers 404. No gig data ever crosses here.
 */
export async function GET(request: Request) {
  if (!isService()) return notInThisRole();
  let store;
  try {
    store = keysStore();
  } catch {
    return Response.json({ ok: false, error: "License service unavailable." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
  return handleLicenseKey(request, store);
}
