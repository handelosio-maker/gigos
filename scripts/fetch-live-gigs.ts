/**
 * Fetch live gigs for every lane in gigos.profile.json into scout_gigs.
 *
 *   npm run demo:live                         → into demo.db (the default target)
 *   npx tsx scripts/fetch-live-gigs.ts --real → into DATABASE_URL / gigos.db
 *
 * Safety: refuses to write anywhere but demo.db unless --real is passed.
 * Non-fatal by design: offline or API errors print a line and exit 0, so
 * `npm run demo` still starts. The work itself lives in lib/live-gigs.ts.
 */
import path from "node:path";
import { createClient } from "@libsql/client";
import { resolvePlan } from "../lib/license";
import { fetchLiveGigs } from "../lib/live-gigs";
import { loadLocalEnv } from "../lib/load-env";
import { GATE_LINE, proLive, unlockUrl } from "../lib/pro";
import { readProfile } from "../lib/profile";

loadLocalEnv();

const REAL = process.argv.includes("--real");
const url =
  process.env.DATABASE_URL ?? `file:${path.join(process.cwd(), REAL ? "gigos.db" : "demo.db")}`;
if (!REAL && !url.endsWith("demo.db")) {
  console.error(`Refusing to write live gigs to ${url} — pass --real to target a non-demo DB.`);
  process.exit(1);
}

async function main() {
  const profile = readProfile();
  if (profile.lanes.length === 0) {
    console.log("Live gigs skipped — no lanes in the profile yet. Run `npm run setup` first.");
    return;
  }
  const { plan, reason } = await resolvePlan();
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  try {
    const result = await fetchLiveGigs({ client, profile, plan, replaceSeeded: !REAL });
    if (result.skipped) {
      console.log(result.skipped);
      return;
    }
    for (const lane of result.lanes) {
      console.log(`${lane.label}: ${lane.fetched} fetched, ${lane.kept} kept, ${lane.added} new`);
    }
    if (result.notice) console.log(result.notice);
    if (proLive() && plan.tier === "free") {
      console.log(GATE_LINE);
      console.log(unlockUrl());
      if (reason && reason !== "no key") console.log(`Key: ${reason}`);
    }
    console.log(`→ ${url}`);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.log(`Live gigs skipped (${err instanceof Error ? err.message : err}).`);
});
