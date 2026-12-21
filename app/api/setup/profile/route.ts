import { existsSync } from "node:fs";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { dbClient } from "@/lib/db";
import { LANES } from "@/lib/lanes";
import { profileFile, readProfile, validateProfile, writeProfile } from "@/lib/profile";
import { applyProfileToDb } from "@/lib/profile-apply";

/**
 * The Setup page's door to gigos.profile.json.
 *  GET  → the current profile (v1 upgraded in memory), whether this is the demo, and the lane list.
 *  POST → validate, write, re-band / re-score the database, refresh every page.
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
    const prev = existsSync(file) ? readProfile(file) : null;
    writeProfile(next, file);
    const { rebanded, rescored } = await applyProfileToDb(dbClient, prev, next);
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, rebanded, rescored });
  } catch (err) {
    return NextResponse.json({ ok: false, error: message(err) }, { status: 500 });
  }
}
