import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readEnvValue, upsertEnvLine } from "../env-file";
import { FREELANCER_API, freelancerApi } from "../freelancer";
import { waitingNotice } from "../live-gigs";
import { loadLocalEnv } from "../load-env";

afterEach(() => {
  vi.unstubAllEnvs();
  delete process.env.GIGOS_T_A;
  delete process.env.GIGOS_T_B;
  delete process.env.GIGOS_T_C;
  delete process.env.NOT_GIGOS_T;
});

describe("loadLocalEnv", () => {
  it("loads .env.local before .env, never over an existing variable", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-load-"));
    vi.stubEnv("GIGOS_ENV_FILE", path.join(dir, ".env.local"));
    vi.stubEnv("GIGOS_T_B", "shell");
    writeFileSync(path.join(dir, ".env.local"), "GIGOS_T_A=local\nGIGOS_T_B=local\n");
    writeFileSync(path.join(dir, ".env"), "GIGOS_T_A=dotenv\n");
    loadLocalEnv(dir);
    expect(process.env.GIGOS_T_A).toBe("local");
    expect(process.env.GIGOS_T_B).toBe("shell");
  });
  it("loads only GIGOS_ variables, never a database URL from the file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-load-"));
    vi.stubEnv("GIGOS_ENV_FILE", path.join(dir, ".env.local"));
    writeFileSync(path.join(dir, ".env.local"), "GIGOS_T_C=yes\nNOT_GIGOS_T=no\nTURSO_DATABASE_URL=libsql://nope\nDATABASE_URL=file:/nope\n");
    const before = { turso: process.env.TURSO_DATABASE_URL, db: process.env.DATABASE_URL };
    loadLocalEnv(dir);
    expect(process.env.GIGOS_T_C).toBe("yes");
    expect(process.env.NOT_GIGOS_T).toBeUndefined();
    expect(process.env.TURSO_DATABASE_URL).toBe(before.turso);
    expect(process.env.DATABASE_URL).toBe(before.db);
  });
  it("ignores missing files", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gigos-load-"));
    vi.stubEnv("GIGOS_ENV_FILE", path.join(dir, "none"));
    expect(() => loadLocalEnv(dir)).not.toThrow();
  });
});

describe("env-file, freelancerApi, waitingNotice", () => {
  it("replaces an export/quoted line instead of duplicating it", () => {
    const f = path.join(mkdtempSync(path.join(tmpdir(), "gigos-env-")), ".env.local");
    writeFileSync(f, 'export GIGOS_KEY = "old"');
    expect(readEnvValue(f, "GIGOS_KEY")).toBe("old");
    upsertEnvLine(f, "GIGOS_KEY", "new");
    expect(readEnvValue(f, "GIGOS_KEY")).toBe("new");
  });
  it("freelancerApi defaults and trims the override", () => {
    expect(freelancerApi({})).toBe(FREELANCER_API);
    expect(freelancerApi({ GIGOS_FREELANCER_API: "http://127.0.0.1:1/api//" })).toBe("http://127.0.0.1:1/api");
  });
  it("counts the waiting lanes", () => {
    expect(waitingNotice([])).toBeNull();
    expect(waitingNotice(["A"])).toBe("A waits for a key");
    expect(waitingNotice(["A", "B", "C"])).toBe("A and 2 more lanes wait for a key");
  });
});
