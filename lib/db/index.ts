import "server-only";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

// Turso in the cloud (TURSO_* / DATABASE_* envs); the local SQLite file
// otherwise. Migrations and seed are manual scripts now (npm run db:migrate /
// db:seed) — nothing runs at boot (JOBDASH-003 §1).
const url =
  process.env.TURSO_DATABASE_URL ??
  process.env.DATABASE_URL ??
  `file:${path.join(process.cwd(), "gigos.db")}`;
const authToken =
  process.env.TURSO_AUTH_TOKEN ?? process.env.DATABASE_AUTH_TOKEN ?? undefined;

export type ScoutDb = LibSQLDatabase<typeof schema>;

// Cache across HMR reloads in dev so we don't reopen a client every request.
const globalForDb = globalThis as unknown as { __scoutDb?: ScoutDb; __scoutClient?: Client };

/** The raw libsql client behind `db` — for lib/ code that speaks SQL (live gigs, profile apply). */
export const dbClient: Client =
  globalForDb.__scoutClient ?? (globalForDb.__scoutClient = createClient({ url, authToken }));

export const db: ScoutDb = globalForDb.__scoutDb ?? (globalForDb.__scoutDb = drizzle(dbClient, { schema }));

export { schema };
