---
name: gigos
description: GigOS — a freelance-gig command center that runs as a skill, not an app. Use when the user wants to set up GigOS for their freelancing lane, see the top earners in a lane and what they share, add a lane, find gigs that fit, score briefs, draft and grade a one-page proposal, log a client reply, see what is overdue, or review their freelance pipeline. Everything runs locally on their machine with the LLM they already have (Claude Code, Ollama, or any OpenAI-compatible server). Triggers include "set up gigos", "add a lane", "show me the market for X", "find me gigs", "score this brief", "write a proposal for", "what should I chase today", "mark <client> as won/paid", "open gigos".
---

# GigOS: run your freelance pipeline from the terminal

GigOS is not an app you sign up for. It is a folder on the user's machine with a
SQLite file, a set of engines, and this skill telling you how to drive them.
There is no account, no server of ours, no API key. The model that writes the
proposals is whatever the user already runs: Claude Code (default), Ollama, or
an OpenAI-compatible local server. Nothing leaves their computer unless they
point it somewhere.

## Where GigOS lives

`GIGOS_HOME` if set, else `~/gigos`. Every command below runs there. If the
folder is missing, run the installer first (see Install).

## Install (once)

```bash
curl -fsSL https://raw.githubusercontent.com/handelosio-maker/gigos/main/scripts/install.sh | bash
```

or, with the repository already cloned, `bash scripts/install.sh`. It installs
dependencies, creates the database and registers this skill; it writes no
profile. Until a lane is saved, every page of the app opens on the lane
question (`/setup?first=1`), so run **Set up** (below) next. Then ask the user
for two things that setup does not: `name` (signs every proposal) and
`profilePath` (the résumé or profile file the writer may draw facts from), both
in `gigos.profile.json`.

## Set up (lane → top 10 earners → 3 trends → fit → rates)

On "set up gigos", "add a lane" or "show me the market for X", drive
`npm run setup` with flags. It never needs the dev server. You ask the user in
chat, one step at a time, and pass their answers; **you never choose a lane, a
trend, a weight or a floor for them.**

1. **Lane.** Show the list and ask which is theirs:
   `web-dev` Web development · `shopify` Shopify / e-commerce · `wordpress` WordPress ·
   `mobile` Mobile apps · `ai-automation` AI & automation · `data` Data & analytics ·
   `design` Design & branding · `ui-ux` UI/UX · `copywriting` Copywriting & content ·
   `video` Video & animation · `marketing` Marketing & SEO · `translation` Translation ·
   or `other:<what they type>` (e.g. `other:Video Editing`).
2. **Market.** Run `npm run setup -- --market <lane> --json` and read the user the
   top 10 (name, rate, rating, jobs, country, profile link) and the shared-skill
   list with its counts. Say plainly that it is a count of skills shared by those
   10, not advice. Ask them to pick exactly 3 trends (from the list, or typed).
   If it exits 2, Freelancer.com was unreachable: ask for 3 trends by hand.
3. **Fit.** Offer the defaults and ask what to change: weights
   `skills 50 · budget 25 · competition 10 · engagement 5 · platform 10`
   (whole numbers, need not sum to 100) and cut-offs `Strong from 75 · Stretch from 50`.
4. **Rates.** Hourly floor ($30), fixed floor ($1500), never-want words.

Then save in one command, quoting multi-word values. `--fetch` pulls the first
10 gigs right after the save, so Discover is not empty on the user's first look:

```bash
npm run setup -- --lane shopify --trends "WordPress,Website Design,HTML" \
  --weights skills=50,budget=25,competition=10,engagement=5,platform=10 \
  --cutoffs 75,50 --floor 30,1500 --off-lane "logo,data entry" --yes --fetch
```

Any flag left out keeps the current profile's value (printed as `kept`). Add
`--add` to append a lane instead of replacing the list; `--refresh-market`
re-fetches every lane's cached top 10. Interactive `npm run setup` asks
"Fetch your first 10 gigs now?" instead of needing the flag. Saving re-scores the open scouted briefs
with the new weights and re-bands every gig with the new cut-offs, so Discover,
the Board and the chips agree at once. The same four steps exist in the app at
`/setup`; the Market card at the top of Discover shows the lanes and has a
"Fetch live gigs" button.

`gigos.profile.json` is the whole domain targeting: each lane's own word plus its 3 trends become
the queries the gig fetch runs (10 kept per lane) and the keywords scoring
looks for; the lanes replace the gig-type buckets in Insights. It is gitignored.

## Choosing the brain

| Setting | What answers |
| --- | --- |
| (nothing) or `GIGOS_LLM=claude` | the user's Claude Code subscription via `claude -p` |
| `GIGOS_LLM=ollama` + `GIGOS_LLM_MODEL=llama3.1` | a local Ollama model |
| `GIGOS_LLM=openai` + `GIGOS_LLM_URL=http://localhost:1234/v1` | LM Studio, llama.cpp, vLLM, or a hosted API |

Put these in `.env.local`. Never ask the user to paste a key into chat; tell them
which variable to set.

## Commands

All from `$GIGOS_HOME`.

| Goal | Command |
| --- | --- |
| Set up a lane (see **Set up**) | `npm run setup -- --lane <id> --trends a,b,c … --yes --fetch` |
| Add a lane | same, with `--add` |
| Show the market for a lane | `npm run setup -- --market <id\|other:text> --json` |
| Refresh every lane's cached market | `npm run setup -- --refresh-market` |
| Pull today's live briefs for every lane into Discover | `npx tsx scripts/fetch-live-gigs.ts --real` |
| Open the dashboard | `npm run dev` → http://localhost:3313 |
| Try it on fictional data (never touches the real DB or profile) | `npm run demo` → http://localhost:3314 |
| Draft + grade a proposal for a gig | `curl -s -X POST localhost:3313/api/pitch/generate -H 'content-type: application/json' -d '{"gigId":"<id>"}'` |
| Draft a proposal from a pasted brief (no gig yet) | same route with `{"manual":{"client":"…","gigTitle":"…","brief":"…"}}` |
| What is overdue right now | GET `localhost:3313/api/command` or open `/command` |
| Read the pipeline | `sqlite3 gigos.db "select client, gig_title, status, budget from gigs order by updated_at desc"` |
| Move a gig | PATCH `localhost:3313/api/gigs/<id>` with `{"status":"won"}`; the engine stamps `wonAt` etc. |

The dev server must be running for the `/api/*` calls. Start it in the
background if it is not (`lsof -ti :3313` tells you). `npm run setup` and the
fetch script need no server.

## Rules you keep for the user

- **Nothing is sent on their behalf.** GigOS drafts; the user sends from the
  platform. Never post a proposal, email or message anywhere — and never contact
  the top earners the market lists.
- **The user picks.** Lane, trends, weights, cut-offs and floors come from the
  user's answers, never from you. Offer the defaults; do not fill them in.
- **Facts only.** An unknown budget stays null. A claim you cannot verify from
  the brief or the profile does not go into a proposal.
- **Inbox suggestions are proposals, not actions.** A Gmail-derived status change
  waits in `/inbox-sync` until the user accepts it.
- **Demo data never mixes with real data.** `npm run demo` uses `demo.db` and
  `scripts/demo.profile.json` on :3314; the real pipeline is `gigos.db` and
  `gigos.profile.json` on :3313.
- Proposals land in `pitches/<gigId>/proposal.{html,pdf}`. Open the PDF for the
  user rather than pasting the whole thing into chat.

## A typical morning

1. `npx tsx scripts/fetch-live-gigs.ts --real` — report the per-lane line
   ("Shopify / e-commerce: 36 fetched, 10 kept, 10 new").
2. Open `/triage`, or query `scout_gigs where status='new' order by score desc
   limit 5`, and read the top five back with their fit reason.
3. For the one the user picks: promote it, generate the proposal, report the
   grade and the weakest rubric line, offer one refine pass.
4. `/command`: read out what is overdue (unanswered proposals, unsent
   contracts, unpaid invoices).
