---
name: gigos
description: GigOS — a freelance-gig command center that runs as a skill, not an app. Use when the user wants to find gigs that fit their lane, score briefs, draft and grade a one-page proposal, log a client reply, see what is overdue, or review their freelance pipeline. Everything runs locally on their machine with the LLM they already have (Claude Code, Ollama, or any OpenAI-compatible server). Triggers include "find me gigs", "score this brief", "write a proposal for", "what should I chase today", "mark <client> as won/paid", "open gigos".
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
curl -fsSL https://raw.githubusercontent.com/Pranav-Patil-Solutions/gigos/main/scripts/install.sh | bash
```

or, with the repository already cloned, `bash scripts/install.sh`. It installs
dependencies, creates the database, copies `gigos.profile.example.json` to
`gigos.profile.json`, and prints what to edit. Then ask the user three things
and write them into `gigos.profile.json`:

0. **Who they are**: `name` (signs every proposal) and `profilePath`, the résumé
   or profile file the writer may draw facts from. Nothing else is ever claimed.
1. **What they bid on**: 8–20 keywords with a weight each (`"skills"`), e.g. a
   copywriter gets `"landing page copy": 14, "email sequence": 12, "brand voice": 10`.
2. **What they never want** (`"offLane"`), e.g. a designer lists `"wordpress plugin"`.
3. **Their floor**: `budgetFloor.hourlyUsd` and `budgetFloor.fixedUsd`.

The profile is the whole "domain targeting". Change the profile, and Discover,
scoring and the proposal writer follow.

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
| Pull today's live briefs that fit the profile into Discover | `npx tsx scripts/fetch-live-gigs.ts --real` |
| Open the dashboard | `npm run dev` → http://localhost:3313 |
| Try it on fictional data (never touches the real DB) | `npm run demo` → http://localhost:3314 |
| Draft + grade a proposal for a gig | `curl -s -X POST localhost:3313/api/pitch/generate -H 'content-type: application/json' -d '{"gigId":"<id>"}'` |
| Draft a proposal from a pasted brief (no gig yet) | same route with `{"manual":{"client":"…","gigTitle":"…","brief":"…"}}` |
| What is overdue right now | GET `localhost:3313/api/command` or open `/command` |
| Read the pipeline | `sqlite3 gigos.db "select client, gig_title, status, budget from gigs order by updated_at desc"` |
| Move a gig | PATCH `localhost:3313/api/gigs/<id>` with `{"status":"won"}`; the engine stamps `wonAt` etc. |

The dev server must be running for the `/api/*` calls. Start it in the
background if it is not (`lsof -ti :3313` tells you).

## Rules you keep for the user

- **Nothing is sent on their behalf.** GigOS drafts; the user sends from the
  platform. Never post a proposal, email or message anywhere.
- **Facts only.** An unknown budget stays null. A claim you cannot verify from
  the brief or the profile does not go into a proposal.
- **Inbox suggestions are proposals, not actions.** A Gmail-derived status change
  waits in `/inbox-sync` until the user accepts it.
- **Demo data never mixes with real data.** `npm run demo` uses `demo.db` on
  :3314; the real pipeline is `gigos.db` on :3313.
- Proposals land in `pitches/<gigId>/proposal.{html,pdf}`. Open the PDF for the
  user rather than pasting the whole thing into chat.

## A typical morning

1. `npx tsx scripts/fetch-live-gigs.ts --real` — report how many fit.
2. Open `/triage`, or query `scout_gigs where status='new' order by score desc
   limit 5`, and read the top five back with their fit reason.
3. For the one the user picks: promote it, generate the proposal, report the
   grade and the weakest rubric line, offer one refine pass.
4. `/command`: read out what is overdue (unanswered proposals, unsent
   contracts, unpaid invoices).
