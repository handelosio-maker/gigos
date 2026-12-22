import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { dbClient } from "@/lib/db";
import { laneLimitError } from "@/lib/key-slot";
import { LANES } from "@/lib/lanes";
import { resolvePlan } from "@/lib/license";
import { proLive, unlockUrl } from "@/lib/pro";
import { profileFile, readPreviousProfile, readProfile, validateProfile, writeProfile } from "@/lib/profile";
import { applyProfileToDb } from "@/lib/profile-apply";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * The Setup page's door to gigos.profile.json.
 *  GET  → the current profile (v1 upgraded in memory), whether this is the demo, and the lane list.
 *  POST → validate, re-band / re-score the database, write, refresh every page.
 *         Same-origin JSON only (see lib/request-guard.ts).
 */

const isDemo = () => process.env.GIGOS_DEMO === "1";
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function GET() {
  try {
    return NextResponse.json({ ok: true, profile: readProfile(), demo: isDemo(), lanes: LANES });
  } catch (err) {
    return NextResponse.json({ ok: false, error: message(err) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  if (isDemo()) {
    return NextResponse.json(
      { ok: false, error: "Demo profile is read-only; run npm run setup on your real GigOS." },
      { status: 403 },
    );
  }
  let body: { profile?: unknown };
  try {
    body = (await request.json()) as { profile?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON with a profile." }, { status: 422 });
  }
  let next;
  try {
    next = validateProfile(body?.profile);
  } catch (err) {
    return NextResponse.json({ ok: false, error: message(err) }, { status: 422 });
  }
  try {
    const file = profileFile();
    // An unreadable previous file is replaced, and the database re-done in full.
    const { prev, warning } = readPreviousProfile(file);
    if (proLive()) {
      const { plan } = await resolvePlan();
      const limit = laneLimitError(plan, prev?.lanes.length ?? 0, next.lanes.length);
      if (limit) return NextResponse.json({ ok: false, error: limit, unlock: unlockUrl() }, { status: 402 });
    }
    // Database first: if it fails, nothing was written and the next save retries it.
    const { rebanded, rescored } = await applyProfileToDb(dbClient, prev, next, { full: warning !== null });
    writeProfile(next, file);
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, rebanded, rescored, warning });
  } catch (err) {
    return NextResponse.json({ ok: false, error: message(err) }, { status: 500 });
  }
}
