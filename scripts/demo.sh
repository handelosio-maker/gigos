#!/usr/bin/env bash
# Demo mode: a fresh, fictional demo.db on port 3314. Never touches gigos.db.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -f demo.db
rm -rf ./pitches-demo
export DATABASE_URL="file:$(pwd)/demo.db"
npx tsx scripts/migrate.ts
SEED_SHIFT_TO_NOW=1 npx tsx scripts/seed.ts
# The demo runs on a fixed, committed profile and never reads or writes yours.
export GIGOS_DEMO=1 GIGOS_PROFILE="$(pwd)/scripts/demo.profile.json"
# Real, current briefs from the Freelancer.com public API (skipped if offline).
npx tsx scripts/fetch-live-gigs.ts || true
[ "${1:-}" = "--seed-only" ] && exit 0
# Free :3314 if an older demo is still running.
old=$(lsof -ti :3314 -sTCP:LISTEN || true)
[ -n "$old" ] && kill $old && sleep 1
export NEXT_DIST_DIR=.next-demo PITCH_DEMO=1 PITCH_DIR=pitches-demo
exec npx next dev --port 3314
