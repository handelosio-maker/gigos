/**
 * "Is this key active?" — the one question the service answers to the app.
 * Pure over a `KeysStore`, so it is tested without a server or a database.
 */

import { KEY_RE } from "./key-format";
import type { KeysStore } from "./keys";

const json = (status: number, body: unknown): Response =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function handleLicenseKey(request: Request, store: KeysStore): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const key = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  if (!KEY_RE.test(key)) return json(401, { ok: false, error: "Unknown key." });
  try {
    const row = await store.byKey(key);
    if (!row) return json(401, { ok: false, error: "Unknown key." });
    return json(200, { ok: true, status: row.status, renewsAt: row.renewsAt ? row.renewsAt.toISOString() : null });
  } catch {
    return json(503, { ok: false, error: "License service unavailable." });
  }
}
