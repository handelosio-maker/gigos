/**
 * Next loads `.env.local` for the app; the `tsx` scripts (setup, the fetch)
 * must do it themselves so the terminal door sees `GIGOS_KEY` and friends.
 * Existing environment variables win; a missing or unreadable file is ignored.
 */

import { existsSync } from "node:fs";
import path from "node:path";

export function loadLocalEnv(cwd: string = process.cwd()): void {
  // GIGOS_ENV_FILE relocates .env.local (tests, or a user who keeps it elsewhere).
  const files = [process.env.GIGOS_ENV_FILE ?? path.join(cwd, ".env.local"), path.join(cwd, ".env")];
  for (const file of files) {
    if (!existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
    } catch {
      // unreadable env file: the scripts still run on the environment they have
    }
  }
}
