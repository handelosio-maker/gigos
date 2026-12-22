import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000 });

const KEY = "gk_" + "f".repeat(32);
function run(args: string[]) {
  const dir = mkdtempSync(path.join(tmpdir(), "gigos-clikey-"));
  const env = {
    ...process.env,
    GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/x.db`, GIGOS_ENV_FILE: `${dir}/.env.local`,
    GIGOS_LICENSE_FILE: `${dir}/license.json`, GIGOS_UNLOCK_URL: "https://x/unlock",
    GIGOS_SERVICE_URL: "http://127.0.0.1:1", GIGOS_KEY: "",
    GIGOS_MARKET_FIXTURE: path.join(process.cwd(), "lib/__tests__/fixtures/market-shopify.json"),
  };
  return new Promise<{ dir: string; status: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn("npx", ["tsx", "scripts/setup.ts", ...args], { env });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (status) => resolve({ dir, status, stdout, stderr }));
  });
}

describe("npm run setup -- --key", () => {
  it("keeps the key when the service is unreachable", async () => {
    const r = await run(["--key", KEY]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("couldn't reach the GigOS service");
    expect(readFileSync(`${r.dir}/.env.local`, "utf8")).toContain(KEY);
  });
  it("rejects a malformed key and writes nothing", async () => {
    const r = await run(["--key", "abc"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("not a GigOS key");
    expect(existsSync(`${r.dir}/.env.local`)).toBe(false);
  });
});
