import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FIXTURE = path.join(process.cwd(), "lib/__tests__/fixtures/market-shopify.json");
function run(args: string[], env: Record<string, string>) {
  return spawnSync("npx", ["tsx", "scripts/setup.ts", ...args], { encoding: "utf8", env: { ...process.env, GIGOS_MARKET_FIXTURE: FIXTURE, ...env } });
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
