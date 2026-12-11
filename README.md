# Gigos

A personal freelance-gig command center: everything from spotting a brief to
getting paid, on one local dashboard. Built per **GIGOS-001** as a fork of
`~/scout-dashboard` (Job Scout) with the domain fully remapped from job
applications to freelance gigs — same stack, same "Aurora Signal" dark design
system, same shell and keyboard model.

Local-first by design: a SQLite file on this machine, no cloud account required.

## Run it

```bash
npm install
npm run db:migrate   # create the schema
npm run db:seed      # sample gigs so the screens aren't empty
npm run dev          # http://localhost:3313
```

Port 3313 is Gigos. Job Scout owns 3312 — both can run side by side.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 3313 |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Vitest suite |
| `npm run db:generate` | Generate a Drizzle migration from schema changes |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Seed sample data |
| `npm run db:refresh` | Apply the latest real-data sweep (idempotent) |
| `npm run db:studio` | Drizzle Studio |

## The pipeline

Eleven statuses. The happy path runs left to right:

```
sourced → to_bid → proposal_sent → in_discussion → won → in_progress → delivered → paid
```

- **`sourced`** is triage — a gig that has been spotted but not yet committed to.
- **`to_bid` … `in_progress`** are the five live board columns.
- **`delivered`** and **`paid`** are terminal success.
- **`lost` · `withdrawn` · `ghosted`** collapse into the closed tray.

`lib/constants.ts` is the source of truth for status keys, labels and colors in
JS; `app/globals.css` owns the matching CSS utility classes. Keep the two in sync.

## Screens

| Route | Purpose |
| --- | --- |
| `/` | Overview |
| `/triage` | Work the `sourced` queue — promote or dismiss |
| `/pipeline` | The kanban board across the five live columns |
| `/studio` | Proposal Studio — draft and grade a proposal for a gig |
| `/command` | Command surface / action queue |
| `/inbox-sync` | Client Inbox: Gmail → gig-status proposals for review |
| `/analytics` | Earnings and conversion insights |
| `/a/[id]` | A single gig |

## Domain model

`gigs` carries the commercial shape of the work, not just its title: `budget` +
`rateType` (`fixed` | `hourly` | `milestone`), `budgetFit` (`below` | `in_range` |
`above` | `unknown`), `engagement` (`one_off` | `retainer` | `part_time` |
`contract`), `scope` (`micro` | `small` | `medium` | `large`), a `fitScore` with
its band (`strong` | `stretch` | `skip`), and the timestamps that make the funnel
measurable: `proposalSentAt`, `firstResponseAt`, `wonAt`, `deliveredAt`, `paidAt`.

`scout_gigs` holds raw sourced briefs before promotion. `activities` is the
per-gig log. `proposals` holds Gmail-derived status-change suggestions, which are
always **proposed for review** (`pending` → `accepted` | `dismissed`) and never
applied silently.

## Layout

```
app/          routes + API handlers
lib/          domain logic — constants, transitions, queries, analytics,
              reco/ (fit scoring), pitch/ (proposal generation), email/,
              scrape/, analysis/, posting-check
drizzle/      migrations
scripts/      migrate, seed, refresh-real (dated real-data sweeps)
docs/         build specs (see the note below)
```

## Things worth knowing before you change something

- **LLM calls go through the local Claude CLI** (`lib/llm-cli.ts`), not a hosted
  API key. There are no API credits to spend.
- **Basic auth lives in `proxy.ts`** and is off locally. Set `BASIC_AUTH_USER` /
  `BASIC_AUTH_PASS` to gate a deployed instance.
- **A fresh-baseline migration targets a fresh database only.** Never run it
  against an existing `gigos.db`.
- **Gig sourcing needs a gig-lane feed.** `GIGSCRAPER_DB_PATH` points at the
  scraper database; the Python jobscraper is job-lane only and will not fill this.
- **`docs/` still carries JOBDASH-* filenames** inherited from the Job Scout
  lineage. They are kept as the historical build specs for the engines Gigos
  reuses (apply lifecycle, kit generator, hybrid worker, Gmail fetch). The Gigos
  spec itself is `GIGOS-001`, recorded in `HANDOFF.md`. Read a JOBDASH doc for the
  engine's mechanics, not for current Gigos vocabulary.

## Keeping the data real

`scripts/seed.ts` is demo data. The live pipeline is filled by dated,
facts-only sweep scripts instead:

- `fill-real.ts` — the original one-shot (Gmail sweep 2026-07-18). It **wipes**
  gigs/activities/scout_gigs before writing, so it is a fresh-start tool only.
- `refresh-real.ts` — the incremental successor (Gmail sweep 2026-09-25), run
  with `npm run db:refresh`. Surgical and **idempotent**: it drops dead leads,
  closes what aged out, re-dates what stalled, and adds what the sweep found,
  while preserving real history (closed gigs and their graded proposals). A
  second run prints `Already up to date`.

Both follow one invariant: **facts only**. Unknown budgets and values stay
null rather than being estimated, and a claim that could not be verified is
written down as unverified. Freelancer.com serves a login wall to
unauthenticated fetches, so `posting-check` returns `unknown` — never `expired`
— for its URLs; a lead dropped for staleness is dropped on age and
never-actioned, not on a probed 404.

`HANDOFF.md` records build state and what is verified true; `EVOLUTION.md` records
the deltas that came out of each bug or misstep.
