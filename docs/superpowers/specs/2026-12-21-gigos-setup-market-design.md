# GigOS Setup & Market: pick a lane, learn from the top earners, fetch what fits

Date: 2026-12-21 · Status: draft for Pranav's approval · Branch: `launch/linkedin-prep` (or a new `feat/setup-market` off `main`)

## Intent and the why

Today GigOS knows what a freelancer bids on only because they hand-edited
`gigos.profile.json`. A new user has no guided way to say "this is my
freelancing", no view of what actually earns in that lane, and no way to
change what GigOS calls a Strong, Stretch or Skip fit.

Pranav's strategy for the launch: **the user first picks their freelancing
lane, GigOS shows the top 10 earners in that lane and the skills they share,
the user picks 3 of those "trends", and GigOS writes them into its own
config so the gig fetch targets exactly those.** The user can add more lanes
the same way. During setup GigOS also asks what counts as a fit for them.

This is what makes the "works for any freelancer, not just Pranav" claim in
the LinkedIn posts true.

## Goals

1. A four-step setup (lane → top 10 + trends → fit criteria → rates) that
   ends with a written `gigos.profile.json`, runnable **both** as a terminal
   conversation (`npm run setup`, used by the `gigos` skill on "set up
   gigos") **and** as a Setup page in the app. Same steps, same result.
2. A **Market** view of the top 10 earners in a lane (name, hourly rate,
   rating, jobs done, country, link to their public profile) and the skills
   they share, ranked by how many of the 10 list each skill.
3. Multiple lanes per profile. "Add another lane" repeats the four steps and
   appends; Discover fetches gigs for every lane's chosen trends.
4. Fit criteria the user can set: the scoring weights and the two band
   cut-offs, each shown with the current default to accept or change.
   The weights govern the score the user actually sees on every gig (see
   "One score, one weight set"); every place the app shows a band uses the
   user's cut-offs.
5. No account, no key, nothing sent. The Freelancer.com public API is read
   anonymously, as `fetch-live-gigs.ts` already does.

## Non-goals

- Contacting the top earners or their clients. GigOS drafts nothing for
  them and never messages anyone. (Pranav: "message for more" means
  *more lanes*, not messages to people.)
- Copying a top earner's rate into the user's floor. Freelancer.com's top
  earners charge low rates ($5–75/hr in the Shopify pool on 2026-12-21);
  the floor is always typed by the user.
- Other platforms' earner data (Upwork, Contra, Malt have no public
  directory). Market is Freelancer.com only in this version; the lane and
  trends still drive scoring for gigs from any source.
- Redesigning Discover. It keeps its layout; it gains per-lane fetching and
  a small "lanes" header.

## Anti-goals (would make this a failure even if it works)

- Setup that needs the dev server running before the first terminal run.
- A stored band on a gig card disagreeing with the band Discover shows
  because cut-offs changed.
- Any Pranav-specific lane, keyword or rate left in code.
- Trends presented as "what you should charge" or as advice. They are a
  count of shared skills, labelled as such.

## Constraints (verified against the live API on 2026-12-21)

- `GET https://www.freelancer.com/api/users/0.1/users/directory/?query=<lane query>&limit=100&compact=true&reputation=true&jobs=true&sort_field=rating&sort_order=desc`
  returns at most **100** profiles per call (limit=200 still returns 100);
  `sort_field=earnings` and `earnings_score` return HTTP 400. Each profile
  carries `display_name`, `username`, `hourly_rate`, `location.country`,
  `jobs[].name` (skills), `reputation.earnings_score`,
  `reputation.entire_history.{overall, complete, reviews}`.
- So "top 10 earners" = pull the pool, keep profiles with ≥ 3 completed
  jobs, rank by `earnings_score` desc, take 10. Pools are thin for some
  lanes (copywriting: 11 of 100 had ≥ 3 jobs); the builder may deepen the
  pool with `offset` pages or the lane's secondary queries until 10 remain
  or 300 profiles have been read.
- Public profile URL: `https://www.freelancer.com/u/<username>`.
- `scripts/fetch-live-gigs.ts` already reads the profile's `queries`,
  `skills`, `offLane`, `budgetFloor`, `budgetBelow`; it must keep working
  with the new multi-lane shape.
- There are **two scorers today**. The number shown and banded on every
  scouted gig (`scout_gigs.score`) is written by `scripts/fetch-live-gigs.ts`
  (skill 55 · budget 25 · competition 10 · off-lane −35, substring keyword
  match). `lib/reco/score.ts` (`RECO_WEIGHTS`: bucket 35 · keywords 15 ·
  budget 20 · platform 10 · engagement 5 · fit 15) only re-sorts Discover
  once the pipeline has ≥ 3 active gigs (`app/triage/page.tsx`). Band
  cut-offs live in `lib/constants.ts` (`deriveFitBand`: ≥75 strong, ≥50
  stretch); `components/job-board.tsx` `FIT_FILTERS` repeats 75/50.
- `GIG_BUCKETS` (`lib/constants.ts`) hard-codes shopify / webflow / next.js
  regexes used by reco and by Insights' "where do I win" analysis.
- Discover's **Import** button reads a separate scraper DB
  (`JOBSCRAPER_DB_PATH`, `lib/import.ts`); it is not the live fetch.
- `scout_gigs` has no band column; only `gigs.fitBand` is stored. `deriveFitBand`/`fitBandFor` are called from client components
  (`chips.tsx`, `job-board.tsx`, `board.tsx`) and at write time in
  `lib/actions.ts` (stored `gigs.fitBand`).
- Next.js 16 app router; server components read files, client components
  cannot. Read `node_modules/next/dist/docs/` before writing route code.
- Demo mode (`npm run demo`, `demo.db`, port 3314) must keep working and
  must never write the real profile. Demo uses a fixed demo profile.

## Approaches considered

1. **One engine, two doors** (chosen). Lane list, Market fetch + trend
   extraction, and profile read/write live once in `lib/`. Door one is a
   terminal flow (`npm run setup`) that calls `lib/` directly through
   `tsx`, no server. Door two is a Setup page in the app with API routes
   over the same `lib/`. Most code, but true to "no app, just a skill" and
   the app page is real.
2. App-first, skill drives the app's API: less code, but the terminal setup
   would fail until `npm run dev` runs. Rejected for the first-run story.
3. Claude asks in chat, app shows read-only: least code, but Pranav asked
   for both doors and the trend pick wants a checklist.

Pranav picked 1.

## Decisions confirmed by Pranav (2026-12-21, asked one by one)

- Top 10 earners = profiles with ≥ 3 completed jobs, ranked by earnings score.
- A "trend" = a skill shared by those 10, ranked by how many list it; the user picks 3.
- Weights the user sets: skills 50 · budget 25 · competition 10 · engagement 5 · platform 10, one list driving both scorers.
- Cut-offs the user sets: Strong from 75, Stretch from 50.
- Fetch keeps 10 gigs per lane; Discover's Import stays; a "Fetch live gigs" button is added.
- The user's lanes replace the hard-coded gig buckets in reco and Insights.
- Lane list: 12 curated lanes + Other (typed).
- Market list is fetched on demand and cached in the profile; refresh is explicit.
- Placement: "Setup" in the sidebar; a Market card at the top of Discover.
- Demo profile: one lane, Shopify / e-commerce, with a recorded market snapshot.
- "Message for more" means more lanes; nobody is ever messaged.
- Both doors: terminal (`npm run setup`, no server) and the app page.

## The design

### Profile shape (v2)

`gigos.profile.json` becomes:

```json
{
  "version": 2,
  "name": "…", "headline": "…", "profilePath": "…",
  "lanes": [
    {
      "id": "shopify",
      "label": "Shopify / e-commerce",
      "trends": ["WordPress", "Website Design", "eCommerce"],
      "queries": ["wordpress", "website design", "ecommerce"],
      "skills": { "wordpress": 14, "website design": 14, "ecommerce": 14, "shopify": 10 },
      "pickedAt": "2026-12-21T18:40:00Z",
      "market": { "fetchedAt": "…", "top": [ { "name": "…", "username": "…", "rate": 20, "rating": 5, "jobs": 88, "country": "…", "earningsScore": 6.52, "skills": ["…"] } ], "trends": [ { "skill": "WordPress", "count": 7 } ] }
    }
  ],
  "offLane": ["…"],
  "budgetFloor": { "hourlyUsd": 30, "fixedUsd": 1500 },
  "budgetBelow": { "hourlyUsd": 15, "fixedUsd": 300 },
  "fit": {
    "weights": { "bucket": 35, "keywords": 15, "budget": 20, "platform": 10, "engagement": 5, "fit": 15 },
    "cutoffs": { "strong": 75, "stretch": 50 }
  }
}
```

- A **v1 profile** (flat `skills`/`queries`, no `lanes`) is read as one lane
  labelled "My lane" with `trends: []`; it is rewritten as v2 the first time
  setup saves. Nothing is lost.
- The 3 picked trends become that lane's `queries` (lower-cased) and get the
  lane's top skill weight (14); the lane's own query word is kept at 10 so
  the lane itself still matches. Every lane's `skills` are merged for
  scoring; `queries` are merged, de-duplicated, for fetching.
- `market` is a cache of what the user saw, so the Market screen opens
  instantly and the terminal can print it again. It is refreshed on demand
  ("refresh market"), never automatically.
- The file stays gitignored. `gigos.profile.example.json` is upgraded to v2
  with one example lane. `GIGOS_PROFILE` env still overrides the path.

### Lane list (my call, Pranav asked for "pick from a list")

Twelve lanes, each with a label, a primary directory query and 1–2
secondary queries for deepening the pool:

Web development (web development; javascript) · Shopify / e-commerce
(shopify; ecommerce) · WordPress (wordpress) · Mobile apps (mobile app
development; flutter) · AI & automation (ai; automation) · Data & analytics
(data analysis; python) · Design & branding (graphic design; logo design) ·
UI/UX (ui/ux design; figma) · Copywriting & content (copywriting; content
writing) · Video & animation (video editing; animation) · Marketing & SEO
(digital marketing; seo) · Translation (translation) · plus **Other** (type
your own query; label = what you typed).

They live in `lib/lanes.ts` as data, not UI, so both doors share them.

### Market: top 10 and trends (`lib/market.ts`)

`fetchMarket(lane)` → `{ top: MarketProfile[10], trends: {skill, count}[], pool: number, fetchedAt }`:

1. Pull up to 100 profiles for the primary query, sorted by rating.
2. If fewer than 10 have ≥ 3 completed jobs, pull `offset=100`, then the
   secondary queries, until 10 qualify or 300 profiles were read.
3. Rank qualifying profiles by `earnings_score` desc; ties by completed
   jobs; take 10.
4. Trends = every skill listed by those 10, counted, sorted by count then
   name, top 12 shown. The lane's own primary query word is excluded from
   the trend list when it is among them (picking "Shopify" inside the
   Shopify lane adds nothing).
5. Offline or API error → a typed error the doors show as "Couldn't reach
   Freelancer.com; try again or pick trends by hand" with a free-text
   fallback of 3 skills. Setup never blocks on the network.

Pure ranking/trend logic is a separate function from the fetch so it is
unit-tested on a recorded fixture of the 2026-12-21 Shopify pool.

### One score, one weight set

The weights the user sets must move the number they see, so the fetch
scorer and the reco re-sort read **one** weight set from the profile:

| Key | Default | Meaning for the user | Fetch scorer | Reco re-sort |
| --- | --- | --- | --- | --- |
| `skills` | 50 | the brief matches your lane and trends | skill hits (as today's 55) | bucket + keyword share (today's 35+15) |
| `budget` | 25 | the budget is at or above your floor | as today | as today |
| `competition` | 10 | few bids so far | bids ≤10 / ≤30 as today | not available → skipped |
| `engagement` | 5 | retainer / long-term wording | title regex | as today |
| `platform` | 10 | channel reputation (referral, Toptal, Upwork…) | all Freelancer → skipped | as today |

Each scorer uses the keys it can measure and normalises by the sum of the
keys it used, so the score is always 0–100 and the terminal/app can show
"skills 50 · budget 25 · competition 10 · engagement 5 · platform 10"
as one list. The reco scorer's prior-fit term (`fit` 15) stays internal:
it is the scout score feeding back, not a user preference. Off-lane words
stay a flat −35 and are not a weight.

- Weights are whole numbers ≥ 0; the sum need not be 100.
- **Saving new weights re-scores every `status='new'` scout gig** with the
  fetch scorer (the brief text is stored in `brief_text`), and saving new
  cut-offs re-derives `gigs.fitBand` for every gig with a score. Both run
  inside the profile save in either door, so cards, Discover and filters
  agree. `FIT_FILTERS` in `job-board.tsx` reads the cut-offs too.
- Keyword matching switches from `includes` to a **start-of-word** match
  (`\b` before the keyword, nothing required after), so `ai` no longer hits
  "email" and `seo` no longer hits "closeout", while `react` still matches
  "reactjs". This applies to v1 profiles as well; the EVOLUTION entry says so.
- Cut-offs: `0 < stretch < strong ≤ 100`; `deriveFitBand(score, cutoffs?)`
  and `fitBandFor(band, score, cutoffs?)` take optional cut-offs (defaults
  75/50). Server components read the profile once per request
  (`lib/profile.ts` → `loadProfile()`) and pass `cutoffs` to the client
  components that render chips, boards and filters.

### Lanes replace the hard-coded gig buckets

`GIG_BUCKETS` becomes `gigBucketsFor(profile)`: one bucket per lane, matched
by a regex built from the lane's label, primary query and trends, plus a
final "Other" bucket. Reco's lane share and Insights' "where do I win" table
therefore group by the user's own lanes. A v1 profile yields one bucket,
"My lane", from its skills. The old shopify/webflow/next.js regexes are
deleted together with the unused `SEARCH_QUERIES` and `SCOUT_SCORING_PROMPT`.
Insights keeps its layout; only the bucket names change.

### Fetching per lane

`fetch-live-gigs.ts` keeps **10 per lane** (score ≥ 40, best first) instead
of 10 overall, so a second lane cannot crowd out the first; the summary line
reports per lane ("Shopify: 49 fetched, 10 kept · Copywriting: 31 fetched,
6 kept"). Discover's existing **Import** (scraper DB) stays as it is; the
Market card gains a **Fetch live gigs** button that runs the per-lane fetch
through `POST /api/setup/fetch` and reloads.

### Door one: terminal (`scripts/setup.ts`, `npm run setup`)

A plain `readline` conversation, no extra dependency, runs through `tsx`
against `lib/` directly:

```
GigOS setup
1/4  Your lane:  1 Web development  2 Shopify / e-commerce  3 WordPress … 13 Other   › 2
     Fetching the Shopify market from Freelancer.com… 100 profiles, 39 with 3+ jobs.
2/4  Top 10 earners in Shopify / e-commerce
     #  name            rate   rating  jobs  country   profile
     1  goodCodie       $20/h  5.0     88    PK        freelancer.com/u/goodCodie
     …
     Skills they share:  1 WordPress (7)  2 Website Design (7)  3 HTML (6)  4 PHP (5) …
     Pick 3 (numbers, comma-separated)  › 1,2,8
3/4  What counts as a fit for you?  [Enter keeps the default]
     What matters most: skills 50 › _  budget 25 › _  competition 10 › _  engagement 5 › _  platform 10 › _
     Cut-offs: Strong from 75 › _   Stretch from 50 › _
4/4  Rates: hourly floor $30 › _   fixed floor $1500 › _   never-want words (comma) › logo, data entry
     Saved gigos.profile.json · lane "Shopify / e-commerce" with WordPress, Website Design, eCommerce.
     Add another lane? (y/N)
     Next: npx tsx scripts/fetch-live-gigs.ts --real  · or open Discover.
```

Non-interactive flags, because Claude Code runs commands without a
keyboard and the skill must never pick the trends or the floor itself:
`--lane <id|other:query> --trends a,b,c --weights skills=50,budget=25,…
--cutoffs 75,50 --floor 30,1500 --off-lane logo,"data entry" --yes`, or
`--answers <file.json>` with the same keys. Any step not given keeps the
current profile value (or the default on first run) and is printed as
"kept". `--add` appends a lane instead of replacing; `--market <lane>`
prints the top 10 and trends as JSON (`--json`) or a table without saving;
`--refresh-market` re-fetches every lane's cache. Invoke as
`npm run setup -- --lane shopify …` (npm needs the `--`).

`scripts/install.sh` ends by offering `npm run setup` instead of "edit the
JSON"; it does not run it (a `curl | bash` has no stdin to ask with).

### Door two: the app

- New nav item **Setup** (bottom of the sidebar, gear icon) → `/setup`.
  Four steps on one page, `?step=lane|market|fit|rates`, same order and
  copy as the terminal. Step 2 shows the top 10 as a table (the same
  columns), each name linking to the public profile, and the trends as a
  checklist capped at 3 picks with the count next to each.
- A **Market** card at the top of Discover: "Lane: Shopify / e-commerce ·
  trends WordPress, Website Design, eCommerce · top earner rate $5–75/h ·
  market fetched 21 Dec" with links "change" (→ `/setup`) and "add a lane".
  Discover's "Import"/fetch runs `fetch-live-gigs` logic for all lanes.
- API routes, thin over `lib/`: `GET /api/setup/profile`,
  `POST /api/setup/profile` (validate + save + re-derive bands),
  `GET /api/setup/market?lane=<id>&refresh=1`.
- Demo mode: `/setup` is read-only with a notice ("Demo profile; run
  `npm run setup` on your real GigOS"). `scripts/demo.sh` sets
  `GIGOS_PROFILE=scripts/demo.profile.json`, a committed v2 profile with one
  lane, Shopify / e-commerce, three trends, default weights and cut-offs,
  and a **recorded `market` cache** from the 2026-12-21 pool (the same
  fixture the tests use), so the Market card and `/setup` render offline
  and the demo video never depends on the network. Today `demo.sh` reads
  the real profile; that stops.

### Skill (`skills/gigos/SKILL.md`)

Gains a **Set up** section: on "set up gigos" / "add a lane" / "show me the
market for X", Claude runs `npm run setup -- --market <lane> --json`, shows
the user the top 10 and the trends, asks them (in chat, one step at a time)
for their 3 trends, weights, cut-offs, floor and never-want words, offering
the defaults, then runs `npm run setup -- … --yes` with their answers. It
never chooses a trend, a weight or a floor for them. The profile section is
rewritten around lanes and trends.

### What the user sees afterwards

Discover fetches briefs for every lane's three trends, scores them with the
user's weights, bands them with the user's cut-offs. The Board, chips and
cards agree with Discover. Insights are unchanged.

## What's left to the builder

- Exact table/checklist components in the app (reuse existing shadcn
  pieces; match the light/gold tokens).
- How the per-request profile cache is implemented (React `cache()` or a
  module-level memo keyed by file mtime are both fine).
- Fixture recording for the market tests.
- Whether `fetch-live-gigs.ts` imports the new `lib/profile.ts` loader
  (preferred) or keeps its own; either way one shape, v1 tolerated.
- Copy of the trend fallback when offline.
- Whether `--answers` JSON and the app's `POST /api/setup/profile` body share
  one zod-style validator (preferred) or two.

## Done means

- `npm run setup --lane shopify --trends WordPress,"Website Design",eCommerce --yes`
  on a fresh clone writes a v2 profile; `fetch-live-gigs.ts --real` then
  fetches for those three queries.
- Interactive `npm run setup` completes the four steps with no server.
- `/setup` completes the same four steps in the app; `/setup` in demo mode
  is read-only.
- Changing cut-offs in either door changes the band on an existing gig card
  and in Discover at once; changing weights re-scores the open scouted gigs.
- Insights' "where do I win" groups by the user's lanes; a v1 profile shows
  one lane.
- `npm run demo` renders the Market card and `/setup` with the network off.
- A v1 `gigos.profile.json` still works unchanged until setup saves it.
- `tsc` 0, vitest green including new tests for: v1→v2 reading, ranking +
  trend extraction on the fixture, start-of-word keyword matching, the
  shared weight set in both scorers, weights/cut-offs validation, band
  re-derivation and scout re-scoring, lane buckets, and the non-interactive
  setup flags.
- No Pranav-specific lane, keyword or rate in code (`grep` clean).
