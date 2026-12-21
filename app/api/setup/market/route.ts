import { NextResponse } from "next/server";
import { resolveLane } from "@/lib/lanes";
import { fetchMarket, MarketUnavailableError } from "@/lib/market";
import { readProfile } from "@/lib/profile";

/**
 * GET /api/setup/market?lane=<id|other:text>&refresh=1
 * The lane's top 10 earners and shared skills: the profile's cached snapshot
 * when there is one (and no refresh), else a live fetch. The demo never
 * fetches: it serves its recorded snapshot and ignores `refresh`.
 */

const OFFLINE_MESSAGE = "Couldn't reach Freelancer.com. Try again, or type your 3 trends by hand.";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const laneArg = params.get("lane") ?? "";
  const def = resolveLane(laneArg);
  if (!def) return NextResponse.json({ ok: false, error: `Unknown lane "${laneArg}".` }, { status: 400 });

  const demo = process.env.GIGOS_DEMO === "1";
  const refresh = params.get("refresh") === "1" && !demo;
  if (!refresh) {
    const cached = readProfile().lanes.find((l) => l.id === def.id)?.market;
    if (cached) return NextResponse.json({ ok: true, snapshot: cached, cached: true });
  }
  try {
    const snapshot = await fetchMarket(def);
    return NextResponse.json({ ok: true, snapshot, cached: false });
  } catch (err) {
    if (err instanceof MarketUnavailableError) {
      return NextResponse.json({ ok: false, error: OFFLINE_MESSAGE }, { status: 503 });
    }
    throw err;
  }
}
