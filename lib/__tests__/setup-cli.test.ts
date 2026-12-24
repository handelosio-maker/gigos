import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Every test here spawns the real CLI (1–2 s each; some spawn four).
vi.setConfig({ testTimeout: 60_000 });

const FIXTURE = path.join(process.cwd(), "lib/__tests__/fixtures/market-shopify.json");
/** Every spawn gets its own env and license file unless the test names them, so a developer's real .env.local never leaks in. */
const isolated = (env: Record<string, string>) => ({
  GIGOS_ENV_FILE: path.join(mkdtempSync(path.join(tmpdir(), "gigos-envfile-")), ".env.local"),
  GIGOS_LICENSE_FILE: path.join(mkdtempSync(path.join(tmpdir(), "gigos-licfile-")), "gigos.license.json"),
  ...env,
});
function run(args: string[], env: Record<string, string>) {
  return spawnSync("npx", ["tsx", "scripts/setup.ts", ...args], { encoding: "utf8", env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...isolated(env) } });
}
/** Async runner for tests that serve an HTTP double from this process: spawnSync would block the double. */
function runAsync(args: string[], env: Record<string, string>): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn("npx", ["tsx", "scripts/setup.ts", ...args], { env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...isolated(env) } });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}
function fresh() {
  const dir = mkdtempSync(path.join(tmpdir(), "gigos-setup-"));
  execFileSync("npx", ["tsx", "scripts/migrate.ts"], { env: { ...process.env, DATABASE_URL: `file:${dir}/demo.db` } });
  return { dir, env: { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/demo.db` } };
}

describe("npm run setup (questions)", () => {
  it("answers two lanes at once with how to add the second one, and saves nothing yet", () => {
    const { env } = fresh();
    const r = spawnSync("npx", ["tsx", "scripts/setup.ts"], { encoding: "utf8", input: "1,2\n", env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...isolated(env) } });
    expect(r.stdout).toContain("One lane at a time");
    expect(r.stdout).toContain("add another lane at the end");
    expect(existsSync(env.GIGOS_PROFILE)).toBe(false);
  });
});

describe("npm run setup (non-interactive)", () => {
  it("writes a v2 profile with the picked trends and the market snapshot", () => {
    const { dir, env } = fresh();
    const r = run(["--lane", "shopify", "--trends", "WordPress,Website Design,eCommerce", "--floor", "40,2000", "--yes"], env);
    expect(r.status, r.stderr).toBe(0);
    const p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.version).toBe(2);
    expect(p.lanes[0]).toMatchObject({ id: "shopify", trends: ["WordPress", "Website Design", "eCommerce"], queries: ["wordpress", "website design", "ecommerce"] });
    expect(p.lanes[0].market.top).toHaveLength(10);
    expect(p.budgetFloor).toEqual({ hourlyUsd: 40, fixedUsd: 2000 });
    expect(r.stdout).toContain('Saved');
  });
  it("--add appends a second lane; without it the lane list is replaced", () => {
    const { dir, env } = fresh();
    run(["--lane", "shopify", "--trends", "A,B,C", "--yes"], env);
    run(["--lane", "other:3D Printing", "--trends", "D,E,F", "--yes", "--add"], env);
    let p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.lanes.map((l: { id: string }) => l.id)).toEqual(["shopify", "other:3d-printing"]);
    run(["--lane", "wordpress", "--trends", "G,H,I", "--yes"], env);
    p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.lanes.map((l: { id: string }) => l.id)).toEqual(["wordpress"]);
  });
  it("setup rejects inverted cut-offs", () => {
    const { env } = fresh();
    const r = run(["--lane", "shopify", "--trends", "A,B,C", "--cutoffs", "50,75", "--yes"], env);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Stretch must be below Strong");
  });
  it("replaces a corrupt profile and says so", () => {
    const { dir, env } = fresh();
    writeFileSync(`${dir}/profile.json`, "{ not json");
    const r = run(["--lane", "shopify", "--trends", "A,B,C", "--yes"], env);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Could not read");
    const p = JSON.parse(readFileSync(`${dir}/profile.json`, "utf8"));
    expect(p.lanes.map((l: { id: string }) => l.id)).toEqual(["shopify"]);
  });
  it("--market prints JSON and writes nothing", () => {
    const { dir, env } = fresh();
    const r = run(["--market", "shopify", "--json"], env);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.snapshot.top).toHaveLength(10);
    expect(() => readFileSync(`${dir}/profile.json`)).toThrow();
  });
});

const project = (id: number, title: string) => ({ id, title, description: `${title} brief`, seo_url: `p/${id}`, type: "fixed", budget: { minimum: 100, maximum: 3000 }, currency: { code: "USD" }, jobs: [{ name: "Shopify" }], time_submitted: 1, bid_stats: { bid_count: 3 } });
let freelancer: Server; let freelancerUrl = "";
beforeAll(async () => {
  freelancer = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("/projects/0.1/projects/active/")) {
      const q = decodeURIComponent(new URL(req.url, "http://x").searchParams.get("query") ?? "");
      const list = q === "a" ? Array.from({ length: 12 }, (_, i) => project(i + 1, `A store ${i}`)) : [];
      res.end(JSON.stringify({ result: { projects: list } }));
    } else res.end(JSON.stringify({ result: { users: [] } }));
  });
  await new Promise<void>((r) => freelancer.listen(0, "127.0.0.1", r));
  const addr = freelancer.address() as { port: number };
  freelancerUrl = `http://127.0.0.1:${addr.port}/api`;
});
afterAll(() => freelancer.close());

describe("npm run setup against an empty database file", () => {
  it("migrates the file instead of failing on a missing table", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-setup-"));
    writeFileSync(`${dir}/empty.db`, "");
    const r = run(["--lane", "shopify", "--trends", "A,B,C", "--yes"], { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/empty.db` });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Saved");
  });
});

describe("npm run setup --fetch", () => {
  it("creates the database when missing and fetches the first lane", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-setup-"));
    const env = { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/fresh.db`, GIGOS_FREELANCER_API: freelancerUrl };
    const r = await runAsync(["--lane", "shopify", "--trends", "A,B,C", "--yes", "--fetch"], env);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Shopify / e-commerce: 12 fetched, 10 kept, 10 new");
    expect(existsSync(`${dir}/fresh.db`)).toBe(true);
  });
});

let license: Server; let licenseUrl = ""; let licenseStatus = 200;
beforeAll(async () => {
  license = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.statusCode = licenseStatus;
    res.end(JSON.stringify(licenseStatus === 200 ? { ok: true, status: "active", renewsAt: "2027-01-22T00:00:00.000Z" } : { ok: false }));
  });
  await new Promise<void>((r) => license.listen(0, "127.0.0.1", r));
  licenseUrl = `http://127.0.0.1:${(license.address() as { port: number }).port}`;
});
afterAll(() => license.close());

describe("npm run setup with the switch on", () => {
  const KEY = "gk_" + "d".repeat(32);
  function live(dir: string) {
    return { GIGOS_PROFILE: `${dir}/profile.json`, DATABASE_URL: `file:${dir}/demo.db`, GIGOS_UNLOCK_URL: "https://x/unlock", GIGOS_SERVICE_URL: licenseUrl, GIGOS_ENV_FILE: `${dir}/.env.local`, GIGOS_LICENSE_FILE: `${dir}/gigos.license.json` };
  }
  it("refuses a second lane without a key, allows it with one", async () => {
    const { dir } = fresh();
    const env = live(dir);
    expect((await runAsync(["--lane", "shopify", "--trends", "A,B,C", "--yes"], env)).status).toBe(0);
    const refused = await runAsync(["--lane", "wordpress", "--trends", "D,E,F", "--yes", "--add"], env);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("10 gigs per lane are free. Unlock more lanes");
    const keyed = await runAsync(["--key", KEY], env);
    expect(keyed.status, keyed.stderr).toBe(0);
    expect(keyed.stdout).toContain("Key saved");
    expect(readFileSync(`${dir}/.env.local`, "utf8")).toContain(`GIGOS_KEY=${KEY}`);
    const added = await runAsync(["--lane", "wordpress", "--trends", "D,E,F", "--yes", "--add"], env);
    expect(added.status, added.stderr).toBe(0);
    expect(JSON.parse(readFileSync(`${dir}/profile.json`, "utf8")).lanes).toHaveLength(2);
  });
  it('--key "" removes the key and the cache', async () => {
    const { dir } = fresh();
    const env = live(dir);
    await runAsync(["--key", KEY], env);
    const r = await runAsync(["--key", ""], env);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Key removed");
    expect(readFileSync(`${dir}/.env.local`, "utf8")).not.toContain("GIGOS_KEY");
    expect(existsSync(`${dir}/gigos.license.json`)).toBe(false);
  });
});
