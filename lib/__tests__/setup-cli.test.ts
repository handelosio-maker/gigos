import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const FIXTURE = path.join(process.cwd(), "lib/__tests__/fixtures/market-shopify.json");
function run(args: string[], env: Record<string, string>) {
  return spawnSync("npx", ["tsx", "scripts/setup.ts", ...args], { encoding: "utf8", env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...env } });
}
/** Async runner for tests that serve an HTTP double from this process: spawnSync would block the double. */
function runAsync(args: string[], env: Record<string, string>): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn("npx", ["tsx", "scripts/setup.ts", ...args], { env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...env } });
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
