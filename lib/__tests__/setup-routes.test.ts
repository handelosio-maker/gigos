import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as keyGet, POST as keyPost } from "../../app/api/setup/key/route";
import { POST as profilePost } from "../../app/api/setup/profile/route";
import { laneDef } from "../lanes";
import { DEFAULT_PROFILE, laneFromPick, upsertLane } from "../profile";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/db", async () => {
  const { createClient } = await import("@libsql/client");
  const { drizzle } = await import("drizzle-orm/libsql");
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  const dbClient = createClient({ url: ":memory:" });
  await migrate(drizzle(dbClient), { migrationsFolder: (await import("node:path")).join(process.cwd(), "drizzle") });
  return { dbClient };
});

const KEY = "gk_" + "e".repeat(32);
const one = upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("shopify")!, ["A", "B", "C"]));
const two = upsertLane(one, laneFromPick(laneDef("copywriting")!, ["D", "E", "F"]));
let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "gigos-route-"));
  vi.stubEnv("GIGOS_PROFILE", `${dir}/profile.json`);
  vi.stubEnv("GIGOS_ENV_FILE", `${dir}/.env.local`);
  vi.stubEnv("GIGOS_LICENSE_FILE", `${dir}/license.json`);
  vi.stubEnv("GIGOS_DEMO", "");
  vi.stubEnv("GIGOS_KEY", "");
  vi.stubEnv("GIGOS_UNLOCK_URL", "https://x/unlock");
  vi.stubEnv("GIGOS_SERVICE_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

const post = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://localhost/api", { method: "POST", headers, body: JSON.stringify(body) });

describe("POST /api/setup/profile lane gate", () => {
  it("402s a second lane on Free and writes nothing; one lane saves", async () => {
    expect((await profilePost(post({ profile: one }))).status).toBe(200);
    const res = await profilePost(post({ profile: two }));
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ ok: false, unlock: "https://x/unlock" });
    expect(JSON.parse(readFileSync(`${dir}/profile.json`, "utf8")).lanes).toHaveLength(1);
  });
  it("has no gate while the switch is off", async () => {
    vi.stubEnv("GIGOS_UNLOCK_URL", "");
    expect((await profilePost(post({ profile: two }))).status).toBe(200);
  });
});

describe("/api/setup/key", () => {
  it("saves a key and reports state without echoing it", async () => {
    const res = await keyPost(post({ key: KEY }));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({ ok: true, hasKey: true, tier: "free", reason: "key not checked yet" });
    expect(readFileSync(`${dir}/.env.local`, "utf8")).toBe(`GIGOS_KEY=${KEY}\n`);
    expect(await (await keyGet(new Request("http://localhost/api?check=1"))).json()).toMatchObject({ ok: true, hasKey: true });
  });
  it("a malformed body never removes a saved key; an explicit empty string does", async () => {
    expect((await keyPost(post({ key: KEY }))).status).toBe(200);
    const raw = (body: string) => new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json" }, body });
    expect((await keyPost(raw("{bad"))).status).toBe(422);
    expect((await keyPost(post({}))).status).toBe(422);
    expect((await keyPost(post({ key: 5 }))).status).toBe(422);
    expect(readFileSync(`${dir}/.env.local`, "utf8")).toBe(`GIGOS_KEY=${KEY}\n`);
    const removed = await keyPost(post({ key: "" }));
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({ ok: true, hasKey: false });
    expect(readFileSync(`${dir}/.env.local`, "utf8")).toBe("");
  });
  it("refuses a bad key, a non-JSON post and the demo", async () => {
    expect((await keyPost(post({ key: "nope" }))).status).toBe(422);
    expect((await keyPost(post({ key: KEY }, { "content-type": "text/plain" }))).status).toBe(415);
    vi.stubEnv("GIGOS_DEMO", "1");
    expect((await keyPost(post({ key: KEY }))).status).toBe(403);
    expect(existsSync(`${dir}/.env.local`)).toBe(false);
  });
});
