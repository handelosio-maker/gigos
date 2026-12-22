/**
 * Delete key records whose subscription was canceled more than SERVICE_PURGE_DAYS
 * ago (default 90), as the privacy page promises. Run on a schedule on the service:
 *   SERVICE_DATABASE_URL=… npm run service:purge
 */
import { pgKeysStore } from "../lib/service/pg";

async function main(): Promise<void> {
  const url = process.env.SERVICE_DATABASE_URL;
  if (!url) {
    console.error("SERVICE_DATABASE_URL is not set.");
    process.exit(1);
  }
  const days = Number(process.env.SERVICE_PURGE_DAYS ?? 90);
  const before = new Date(Date.now() - days * 24 * 3600_000);
  const removed = await pgKeysStore(url).purgeCanceledBefore(before);
  console.log(`Removed ${removed} key record(s) canceled before ${before.toISOString().slice(0, 10)}.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
