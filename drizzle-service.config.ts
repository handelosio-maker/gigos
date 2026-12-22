import type { Config } from "drizzle-kit";

// The license service's Postgres schema (GIGOS_ROLE=service). The app's own
// SQLite schema stays in drizzle.config.ts; the two never share a database.
export default {
  schema: "./lib/service/schema.ts",
  out: "./drizzle-service",
  dialect: "postgresql",
  dbCredentials: { url: process.env.SERVICE_DATABASE_URL ?? "postgres://localhost:5432/gigos" },
} satisfies Config;
