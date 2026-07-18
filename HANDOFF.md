# Gigos — build handoff (2026-07-18, post-remap)

**What Gigos is:** a personal freelance-gig command center per **GIGOS-001**:
a fork of `~/scout-dashboard` (Job Scout) with the domain fully remapped from
job applications to freelance gigs. Same stack, same "Aurora Signal" dark
design system, same shell/pages/keyboard model.

**Dev:** `cd ~/gigos && npm run dev` → http://localhost:3313 (Job Scout owns 3312).
DB: local `gigos.db` (SQLite/libSQL), Turso-ready. Basic-auth via `proxy.ts` (off
locally; set BASIC_AUTH_USER/PASS to gate). `npm run db:migrate` then `npm run db:seed`.

## Build history (two layers)
1. **Overlay reskin** (`ce17e4a`, VS Code panel session): labels/vocab/seed/tests
   remapped, engine symbols kept. Superseded by:
2. **Real §3 domain remap** (this session): schema, status keys, and the §5/§6
   engines now natively freelance. The §3a/§3b spec is implemented literally.

## What is TRUE now (verified)
- **Schema (§3a):** table `gigs` (client, gigTitle, platform, fitScore/Band,
  budgetFit below|in_range|above|unknown, budget + rateType fixed|hourly|milestone,
  valueAmount $, engagement one_off|retainer|part_time|contract, scope
  micro|small|medium|large, proposalUrl/briefUrl, pitchVariant/proposalPdfPath,
  proposalGrade/proposalGradedAt, proposalSentAt/firstResponseAt/wonAt/
  deliveredAt/paidAt, closedReason §6 buckets). `scout_gigs` (platform, client,
  budgetFlag, briefText). FKs re-pointed (activities.gigId etc.). Fresh drizzle
  baseline `drizzle/0000_cooing_storm.sql` — old job-domain migrations deleted.
- **Statuses (§3b):** sourced → to_bid → proposal_sent → in_discussion → won →
  in_progress → delivered → paid · closed: lost|withdrawn|ghosted. Board = 5 live
  columns; delivered/paid live in the "Done & closed" tray (group "done").
  Palette per spec in constants.ts + globals.css. Transition stamping in
  `lib/transitions.ts` (pure, unit-tested): proposalSentAt/firstResponseAt/wonAt/
  deliveredAt/paidAt + closedReason defaults (lost→chose_other).
- **Proposal Studio (§5):** `lib/pitch/*` — one-page client proposal
  (hook/approach/deliverables/timeline/investment/CTA) from the base profile
  (`PITCH_BASE_PROFILE`, falls back to KIT_BASE_RESUME then the default resume
  HTML) + live brief (`fetchBrief`, notes fallback) via `claude -p`; grade rubric
  clarity·relevance·pricing·scope·cta (0–100 + overall); keep-best refine loop;
  artifacts in `pitches/<gigId>/proposal.{html,pdf}`; routes under `/api/pitch/*`;
  Studio manual flow posts `{manual:{client,gigTitle,brief}}`.
- **Discover scoring (§5):** `lib/reco/score.ts` re-weighted — bucket 35 ·
  keywords 15 · budget 20 · platform reputation 10 · engagement 5 · fit 15.
- **Insights (§6):** "sent" = has proposal_sent_at. KPI reply rate · win rate ·
  median time to first reply · avg won value (ghost-rate tone). Charts: win
  funnel (sent→replied→in discussion→won→paid) · weekly velocity vs goal 5 ·
  fit vs outcome · earnings over time (won+paid $ by month) · platform
  performance · budget-band outcomes (budgetFit + rateType). Attention banner =
  ghosted with no proposalSentAt, PROPOSAL WAS READY flag. Loss card: §6 buckets
  price/scope_mismatch/timing/chose_other/ghosted + segment tables + Mac-only
  narration (number-allowlist verified).
- **Seed:** 12 gigs across every §3b status (incl. in_progress/delivered/paid
  with values for the earnings chart) + 4 scout gigs.
- **Ship gate:** tsc 0 · vitest 118/118 · `next build` clean · code-reviewer 0 blockers (3 label WARNs fixed) · qa-runner 0 failures · live §5 run graded 78/100 (pitches/…/proposal.pdf) · fresh-db
  migrate+seed clean · all routes 200 on :3313 · board/tiles verified against
  seed (pipeline value $51.5k = the 8 active gigs).

## Gotchas
- Ports: Gigos 3313, Job Scout 3312 — never run both `db:seed` against the same file.
- The posting-expired activity title is a magic string shared by `posting-check.ts`
  (writer) and `timeline.tsx` (reader) — byte-identical, keep in sync.
- `budgetFit`/`platform` are raw text columns; legacy scraper flags (none/bonus/
  de_en/native) are still mapped in reco + import for the external jobscraper DB.
- playwright-core is version-locked to the cached chromium headless shell
  (~/Library/Caches/ms-playwright) — don't bump it casually.
- Two Claude sessions built here simultaneously on 2026-07-18 (see EVOLUTION.md
  #1/#6) — before any future build, check for a concurrent session first.

## Open (small)
- README.md is still create-next-app boilerplate; docs/ still carries JOBDASH tickets.
- No TURSO_*/prod deploy wired — local-only by design so far.
- cmdk palette wrapper (components/ui/command.tsx) is inherited-but-unwired,
  exactly as in Job Scout (openSearch event has no listener there either).
- The drizzle baseline (`0000_cooing_storm.sql`) has no IF NOT EXISTS guards —
  it is for FRESH databases only. Never run `db:migrate` against a pre-remap
  `gigos.db`/`scoutdash.db`; delete the local db file first (and never point it
  at an old Turso instance without a manual migration plan).
