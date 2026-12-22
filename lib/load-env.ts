/**
 * Next loads `.env.local` for the app; the `tsx` scripts (setup, the fetch)
 * must do it themselves so the terminal door sees `GIGOS_KEY` and friends.
 *
 * Only `GIGOS_*` variables are taken from the files: a `DATABASE_URL` or a
 * Turso pair in `.env.local` must never redirect a script (or a test that
 * spawns one) away from the database it was told to use. Existing
 * environment variables win; a missing or unreadable file is ignored.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

export function loadLocalEnv(cwd: string = process.cwd()): void {
  // GIGOS_ENV_FILE relocates .env.local (tests, or a user who keeps it elsewhere).
  const files = [process.env.GIGOS_ENV_FILE ?? path.join(cwd, ".env.local"), path.join(cwd, ".env")];
  for (const file of files) {
    if (!existsSync(file)) continue;
    try {
      for (const [name, value] of Object.entries(parseEnv(readFileSync(file, "utf8")))) {
        if (name.startsWith("GIGOS_") && process.env[name] === undefined) process.env[name] = value;
      }
    } catch {
      // unreadable env file: the scripts still run on the environment they have
    }
  }
}
