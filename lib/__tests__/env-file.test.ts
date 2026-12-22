import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readEnvValue, upsertEnvLine } from "../env-file";

describe("upsertEnvLine", () => {
  it("creates, replaces, keeps neighbours and removes", () => {
    const f = path.join(mkdtempSync(path.join(tmpdir(), "gigos-env-")), ".env.local");
    upsertEnvLine(f, "GIGOS_KEY", "gk_1");
    expect(readFileSync(f, "utf8")).toBe("GIGOS_KEY=gk_1\n");
    writeFileSync(f, "# mine\nGIGOS_LLM=ollama\nGIGOS_KEY=gk_1\n");
    upsertEnvLine(f, "GIGOS_KEY", "gk_2");
    expect(readFileSync(f, "utf8")).toBe("# mine\nGIGOS_LLM=ollama\nGIGOS_KEY=gk_2\n");
    expect(readEnvValue(f, "GIGOS_KEY")).toBe("gk_2");
    upsertEnvLine(f, "GIGOS_KEY", null);
    expect(readFileSync(f, "utf8")).toBe("# mine\nGIGOS_LLM=ollama\n");
    expect(readEnvValue(f, "GIGOS_KEY")).toBeUndefined();
  });
  it("collapses duplicate lines on replace and remove", () => {
    const f = path.join(mkdtempSync(path.join(tmpdir(), "gigos-env-")), ".env.local");
    writeFileSync(f, "GIGOS_KEY=a\nX=1\nGIGOS_KEY=b\n");
    upsertEnvLine(f, "GIGOS_KEY", "c");
    expect(readFileSync(f, "utf8")).toBe("GIGOS_KEY=c\nX=1\n");
    writeFileSync(f, "GIGOS_KEY=a\nX=1\nGIGOS_KEY=b\n");
    upsertEnvLine(f, "GIGOS_KEY", null);
    expect(readFileSync(f, "utf8")).toBe("X=1\n");
  });
});
