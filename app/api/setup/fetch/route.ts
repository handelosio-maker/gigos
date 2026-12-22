import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { dbClient } from "@/lib/db";
import { resolvePlan } from "@/lib/license";
import { fetchLiveGigs } from "@/lib/live-gigs";
import { readProfile } from "@/lib/profile";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * POST /api/setup/fetch — the Market card's "Fetch live gigs": pull current
 * briefs for every lane's trends into scout_gigs, 10 per lane, then refresh
 * Discover. In the demo the live briefs replace the seeded ones, as `npm run demo` does.
 */
export async function POST(request: Request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  try {
    const profile = readProfile();
    const { plan } = await resolvePlan();
    const result = await fetchLiveGigs({ client: dbClient, profile, plan, replaceSeeded: process.env.GIGOS_DEMO === "1" });
    revalidatePath("/triage");
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
