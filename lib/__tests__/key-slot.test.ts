import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FREE, PRO } from "../plan";
import { keySlotState, laneLimitError, saveKey } from "../key-slot";
import { writeLicenseCache } from "../license";
import { GATE_LINE } from "../pro";

const KEY = "gk_" + "c".repeat(32);
const live = { GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: "http://svc" };
const svc = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("key slot", () => {
  it("laneLimitError only when a save grows past the plan", () => {
    expect(laneLimitError(FREE, 0, 1)).toBeNull();
    expect(laneLimitError(FREE, 1, 2)).toBe(GATE_LINE);
    expect(laneLimitError(FREE, 3, 3)).toBeNull();
    expect(laneLimitError(FREE, 3, 2)).toBeNull();
    expect(laneLimitError(PRO, 1, 9)).toBeNull();
  });
  it("saveKey writes the env file, checks the key, and removes it again", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-key-"));
    const envFilePath = path.join(dir, ".env.local"), licenseFile = path.join(dir, "gigos.license.json");
    const env: Record<string, string | undefined> = { ...live };
    const s = await saveKey(KEY, env, { envFilePath, licenseFile, fetchImpl: svc(200, { ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" }) });
    expect(s).toMatchObject({ live: true, tier: "pro", hasKey: true, status: "active" });
    expect(readFileSync(envFilePath, "utf8")).toBe(`GIGOS_KEY=${KEY}\n`);
    expect(env.GIGOS_KEY).toBe(KEY);
    await expect(saveKey("abc", env, { envFilePath, licenseFile })).rejects.toThrow("not a GigOS key");
    const off = await saveKey(null, env, { envFilePath, licenseFile });
    expect(off).toMatchObject({ tier: "free", hasKey: false, reason: "no key" });
    expect(readFileSync(envFilePath, "utf8")).toBe("");
    expect(env.GIGOS_KEY).toBeUndefined();
  });
  it("re-saving the same key while the service is down keeps the grace", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-key-"));
    const envFilePath = path.join(dir, ".env.local"), licenseFile = path.join(dir, "gigos.license.json");
    const env: Record<string, string | undefined> = { ...live, GIGOS_KEY: KEY };
    writeLicenseCache({ key: KEY, status: "active", renewsAt: null, checkedAt: new Date(Date.now() - 3 * 24 * 3600_000).toISOString() }, licenseFile);
    const s = await saveKey(KEY, env, { envFilePath, licenseFile, fetchImpl: svc(500, {}) });
    expect(s.tier).toBe("pro");
    const other = await saveKey("gk_" + "d".repeat(32), env, { envFilePath, licenseFile, fetchImpl: svc(500, {}) });
    expect(other).toMatchObject({ tier: "free", reason: "key not checked yet" });
  });
  it("removing the key also clears a copy in .env", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-key-"));
    const envFilePath = path.join(dir, ".env.local"), licenseFile = path.join(dir, "gigos.license.json");
    writeFileSync(path.join(dir, ".env"), `OTHER=1\nGIGOS_KEY=${KEY}\n`);
    const env: Record<string, string | undefined> = { ...live, GIGOS_KEY: KEY };
    await saveKey(null, env, { envFilePath, licenseFile });
    expect(readFileSync(path.join(dir, ".env"), "utf8")).toBe("OTHER=1\n");
  });
  it("keySlotState is Pro with the switch off and reports the switch", async () => {
    expect(await keySlotState({}, { file: path.join(mkdtempSync(path.join(tmpdir(), "k-")), "l.json") })).toMatchObject({ live: false, tier: "pro", unlockUrl: "" });
  });
});
