/**
 * `gigos.profile.json` on disk: read (v1 upgraded in memory), validate, write.
 * The shape and the pure helpers live in `lib/profile-shape.ts` and are
 * re-exported here, so server code imports everything from one place while
 * client components import the shape module alone (no `node:fs`).
 *
 * No `server-only`, no database: `tsx` scripts and route handlers share it.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_PROFILE, upgradeV1, validateProfile, type ProfileV2 } from "./profile-shape";

export * from "./profile-shape";

export function profileFile(): string {
  return process.env.GIGOS_PROFILE ?? path.join(process.cwd(), "gigos.profile.json");
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Read the profile. Missing file → defaults (no lanes). A v1 file is
 * upgraded in memory. Invalid JSON throws an Error naming the file.
 */
export function readProfile(file: string = profileFile()): ProfileV2 {
  if (!existsSync(file)) return structuredClone(DEFAULT_PROFILE);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`Could not read ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!isRecord(raw)) throw new Error(`Could not read ${file}: not a JSON object`);
  return raw.version === undefined ? upgradeV1(raw) : validateProfile(raw);
}

/** Validate and write the profile (2-space JSON, trailing newline), creating the folder if needed. */
export function writeProfile(p: ProfileV2, file: string = profileFile()): void {
  const valid = validateProfile(p);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(valid, null, 2)}\n`);
}

/** Who signs proposals and where their résumé is (`~` expanded). */
export function bidder(p: ProfileV2): { name: string; profilePath: string | null } {
  const raw = p.profilePath?.trim();
  const profilePath = raw ? (raw.startsWith("~") ? path.join(process.env.HOME ?? "", raw.slice(1)) : raw) : null;
  return { name: p.name.trim() || "the freelancer", profilePath };
}
