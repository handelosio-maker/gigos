import { NextResponse } from "next/server";
import { keySlotState, saveKey } from "@/lib/key-slot";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * The Setup page's Key step.
 *  GET  [?check=1] → the plan in force, the key's last known status (check=1 asks the service now).
 *  POST { key }    → write the key into .env.local (empty removes it), check it, answer the new state.
 */

const isDemo = () => process.env.GIGOS_DEMO === "1";

export async function GET(request: Request) {
  const force = new URL(request.url).searchParams.get("check") === "1";
  return NextResponse.json({ ok: true, ...(await keySlotState(process.env, { force })) });
}

export async function POST(request: Request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  if (isDemo()) {
    return NextResponse.json({ ok: false, error: "Demo profile is read-only; run npm run setup -- --key on your real GigOS." }, { status: 403 });
  }
  let body: { key?: unknown } | null = null;
  try {
    body = (await request.json()) as { key?: unknown };
  } catch {
    body = null;
  }
  // Only an explicit string is a request: "" removes the key; anything else is a bad request, never a removal.
  if (!body || typeof body.key !== "string") {
    return NextResponse.json({ ok: false, error: 'Send { "key": "gk_…" } to save a key, or { "key": "" } to remove it.' }, { status: 422 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await saveKey(body.key)) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 422 });
  }
}
