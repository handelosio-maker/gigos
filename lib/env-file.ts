/**
 * One-line edits to `.env.local`, where the GigOS key lives (never in the
 * profile, which people may share). Other lines are left exactly as they are.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Env } from "./pro";

export function envFile(env: Env = process.env): string {
  return env.GIGOS_ENV_FILE ?? path.join(process.cwd(), ".env.local");
}

const lineFor = (name: string) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);

function unquote(v: string): string {
  const t = v.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
}

export function readEnvValue(file: string, name: string): string | undefined {
  if (!existsSync(file)) return undefined;
  const re = lineFor(name);
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (re.test(line)) return unquote(line.slice(line.indexOf("=") + 1));
  }
  return undefined;
}

/** Replace `NAME=...`, append it, or (value null) remove it. Creates the file. */
export function upsertEnvLine(file: string, name: string, value: string | null): void {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const re = lineFor(name);
  const idx = lines.findIndex((l) => re.test(l));
  if (value === null) {
    if (idx >= 0) lines.splice(idx, 1);
  } else if (idx >= 0) {
    lines[idx] = `${name}=${value}`;
  } else {
    lines.push(`${name}=${value}`);
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, lines.length ? `${lines.join("\n")}\n` : "");
}
