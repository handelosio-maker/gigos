/**
 * Apply the license service's Postgres migrations (drizzle-service/).
 * Run: npm run service:migrate   with SERVICE_DATABASE_URL set.
 * Idempotent: the drizzle migrator tracks applied files.
 */
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function main(): Promise<void> {
  const url = process.env.SERVICE_DATABASE_URL;
  if (!url) {
    console.error("SERVICE_DATABASE_URL is not set.");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    await migrate(drizzle(sql), { migrationsFolder: path.join(process.cwd(), "drizzle-service") });
    console.log("Service migrations up to date.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
