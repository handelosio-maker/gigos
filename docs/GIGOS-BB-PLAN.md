# GigOS in the Brains&Bots format: start-to-end plan

For Pranav. 11 Dec 2026. This is a plan, not code. Nothing here is built, deployed, sent or published yet.

## What "B&B format" means here

We take the **format** that the B&B portals share. We do **not** copy SalesOS or ContentOS content.

The format (from the SalesOS / ContentOS / Lead Assistant handoff, 4 Dec):
- **A light portal with three columns** under a white top bar: list on the left, work area in the middle, "Manage this bot" on the right. No dark sidebar.
- **A gold circle stepper** with four steps. Only the middle column changes; the left and right columns stay put.
- **A top bar** with logo · product name · gold pill · stepper · status chip · DE/EN · test action · Done.
- **A footer:** on the left, what is sample data and what runs where; on the right, "Every bot has its own portal · <product>".
- **No DRAFT / TBD / DEMO labels on screen.** Sample numbers are named as samples in the footer, never presented as results.
- **A human approves** anything that goes to a client.
- **The asset pack:** 4 product screens (1440, plus @2x), a case card for the Examples page (desktop and mobile), one approved caption, and a walkthrough.

## What GigOS is, in that format

**GigOS: a proposal bot for freelancers.** The bot finds gigs, scores their fit, drafts and grades a proposal, and watches each gig until it is paid. The freelancer approves every proposal before it is sent, and nothing is sent automatically.

### Top bar
Logo · "GigOS" · gold pill **"Proposal bot"** · stepper **1 Find · 2 Proposal · 3 Track · 4 Connection** · chip "Bot active" · DE/EN · **Test proposal** · Done.

### Left column: Gigs (the same on every step)
- **Filters:** All · To bid · Sent · Won (with counts).
- **Queue header:** "Ready to bid", plus a count.
- **Rows:** client label (anonymised, e.g. "Fintech startup"), platform, budget band, fit chip (Strong / Stretch / Skip), status pill, and one action (Draft / Follow up / Invoice).
- **Add a gig:** Title · Platform · paste the brief · checkbox "Brief checked by me" · button Add gig.
- **A dark toast** at the bottom, with text that changes per step.

### Middle column: one view per step
| Step | Built from (existing Gigos) | Shows |
|---|---|---|
| **1 Find** | Discover + Triage, `lib/reco/score.ts` | The selected brief, a fit score ring (0–100 + band), "Why you match" reasons, budget fit, engagement, scope chips. Actions: Draft proposal · Skip. |
| **2 Proposal** | Proposal Studio, `lib/pitch/*` | The proposal in parts (Hook · Approach · Deliverables · Timeline · Investment · Next step), a grade per rubric line (clarity, relevance, pricing, scope, CTA) plus the overall grade against the target score, and version history. Actions: Edit · Refine · **Approve** · Reject. Approve marks it ready to send; it does not send it. |
| **3 Track** | Board + Command + Client Inbox, `lib/transitions.ts`, `lib/action-queue.ts` | A stage bar (Sourced → Sent → Talking → Won → In progress → Delivered → Paid), a gig timeline with gold dots, "Next action" cards from the action queue, and Gmail-derived status suggestions to accept or dismiss. |
| **4 Connection** | `lib/email/*`, `lib/llm-cli.ts`, gig-source env | Three cards: **Inbox** (Gmail), **Gig source** (scraper DB), **AI writer** (Claude). Run check shows the real result. "Connected" is shown only after the check has actually passed. Note: "Changing a connection never deletes your gigs, proposals or profile." |

### Right column: Manage this bot (the same on every step)
- The "GigOS proposal bot" card, captioned "Finds gigs, drafts proposals, follows up", with an on/off toggle.
- **3 stats:** proposals sent · win rate · earned this month. Computed from the data that is loaded.
- **Profile card:** base profile v#, button Edit profile.
- **Proposal style card:** Short / Detailed, plus the target score (75 / 80 / 85).
- **Connection card:** inbox and AI writer status, button Change. It opens step 4.
- **Recent changes:** profile saved, proposal approved, gig won.

### Footer
On the left: "Sample gigs shown. Proposals are written by your AI connection and approved by you." On the right: "Every bot has its own portal · GigOS".

## Locked decisions

1. **One app, a new surface.** The portal is built as a new route (`/portal?step=find|proposal|track|connection`) in this Next.js app, reusing `lib/` queries and actions. The old dark screens stay reachable until the portal is accepted, and are retired after that.
2. **Real data is never shown in a demo.** Demos run on a separate `demo.db` through `DATABASE_URL`. `gigos.db` is never touched by demo scripts. Every client in the demo data is an anonymised label.
3. **Light B&B tokens are scoped to the portal:** ink #1F2733 · ink 2 #4A5565 · muted #6B7686 · line #DCE2E9 · soft #F4F7FE · gold #D4AF37 / #B8962A · gold background #FFF8E1 · OK green #2E9E6A / #E8F6EF · page #EDF0F5. Columns use `minmax(0,.92fr) minmax(0,1.85fr) minmax(0,.92fr)` with a 16px gap, on a 1440×900 canvas.
4. **The font is Montserrat** (through `next/font`) until the BBMont file is supplied.
5. **A human approves everything.** No proposal is sent and no status is changed without a click. Gmail suggestions stay "proposed for review" (the existing invariant).
6. **Proposal Studio cannot stall on stage.** Pre-graded proposals are stored for the demo gigs, and Build/Refine falls back to them if the AI writer fails or times out.
7. **DE/EN** works through one dictionary file. New German copy is marked for native review in code comments, not on screen.

## Phases

Each phase ends at a gate. The gate is `tsc --noEmit` with exit code 0, plus vitest, plus the phase's own check. Only the current phase gets designed in detail.

### P0: Housekeeping (½ h)
- Commit the pending work (`refresh-real.ts`, README, EVOLUTION, package.json) on `main`, then branch to `bb-portal`.
- Persist this plan (this file). Add an EVOLUTION entry.
- **Gate:** the tree is clean, and tsc and the tests are green.

### P1: Demo data (1–2 h)
- Add `scripts/seed-demo.ts`, writing about 20 anonymised gigs into `demo.db`. They cover every status, about 6 months of won and paid values, 3 pending inbox suggestions, and 2 stored, graded proposals.
- Add `npm run demo`, which resets `demo.db`, seeds it, and runs `next dev` with `DATABASE_URL=file:demo.db`.
- **Gate:** reset → seed runs twice and gives the same result, and `gigos.db` is unchanged (checksum before and after).

### P2: Portal frame (2–3 h)
- The B&B tokens, the top bar, the stepper (`?step=` in the URL), the three columns, the footer and the DE/EN dictionary.
- The left Gigs column (filters, rows, Add gig, toast) and the right Manage column (bot card, stats, profile, style, connection, recent changes), on live queries.
- **Gate:** an HTTP smoke on `next dev` asserts structural markers (`data-step`, `data-col="gigs|work|manage"`, input names), never copy. A 1440×900 screenshot is taken.

### P3: Step 1, Find (2 h)
- The middle view from reco scoring. Skip moves the gig to closed; Draft opens step 2 with that gig.
- **Gate:** tests for the fit ring and band mapping, plus a smoke check.

### P4: Step 2, Proposal (3 h)
- The parts editor, the rubric grade panel, versions, Refine (the existing keep-best loop), and Approve / Reject. It writes `proposalGrade`, and Approve stamps the gig as ready.
- The fallback to stored proposals.
- **Gate:** one live build with the Claude CLI reaches the target score, and the fallback is tested by forcing a CLI failure.

### P5: Step 3, Track (3 h)
- The stage bar, the timeline, next-action cards, and inbox suggestions (accept / dismiss).
- **Engine fix (EVOLUTION #10):** action-queue rules for `won` (contract overdue), `in_progress` (stalled), and `delivered` (unpaid after N days), with unit tests.
- **Gate:** the new rule tests pass, and every pipeline status that can carry `next_action_due` has a rule that fires.

### P6: Step 4, Connection (2 h)
- The Inbox, Gig source and AI writer cards. Run check makes a real probe (the Claude CLI is present and answers; the Gmail token is valid; the scraper DB is readable) and shows the result with a timestamp.
- **Gate:** each check can fail (tested by removing the env or binary) and can pass.

### P7: Ship gate (1–2 h)
- tsc · vitest · a reset → seed → demo run · an HTTP smoke on `next dev` · the `code-reviewer` agent, then the `qa-runner` agent. Ship only with 0 blockers and 0 failures.
- Retire the dark routes, or link them from Done. The decision comes at this gate.

### P8: B&B pack (2–3 h)
- `bb-pack/product-screens/`: `BrainsBots_gigos_01-find`, `02-proposal`, `03-track` and `04-connection`, each at 1440 and @2x.
- `bb-pack/examples-and-cases/`: a GigOS case card, desktop (1440) and mobile (390), in the same frame as the other cases.
- A walkthrough PDF in DE and EN (one page per step), plus `DEMO.md` with a 3-minute click path: Find → Proposal (approve) → Track (won → paid) → Connection.
- A **draft caption for approval:** "Software that helps freelancers find the right gigs, write winning proposals, and follow every project through to payment." It must not appear on any page until Nima and Metin approve it.
- A `CONTENTS.md` for the pack. Nothing is sent or published.

**Total:** roughly 17–21 h of build across P0–P8.

## Open decisions (yours)

1. **Is GigOS a B&B product or your own?** Your framework feedback keeps HandelOS and WerkOS as your IP. Decide whether GigOS stays yours (shown as a B&B case only) or goes under B&B. This affects the logo and caption in the top bar and the pack.
2. **Caption approval** by Nima and Metin.
3. **The BBMont font and the B&B logo file.** Neither is on this Mac (the `lead-agent-style/src` folder is gone). Until they arrive, the portal uses Montserrat and a text logo.
4. **The dark UI:** retire it at P7, or keep it as "classic".
5. **Hosted demo link (later):** Vercel plus Turso, behind basic auth. On a hosted demo the AI writer only shows the stored proposals.

## Rules while building

- Use the format and do not copy content. No SalesOS / ContentOS text, sample rows or screens.
- No prices for the B&B service, no real names (clients or people), no university marks.
- Sample stats are never presented as results.
- Nothing is deployed, sent or published from this plan.

## 11 Dec cut: the 6 pm hand-over

Pranav needed this today by 18:00, so P2–P6 were cut down to the step B&B itself took first with SalesOS: **a front-end portal on sample data**, with every control working on screen.
- **Built:** `bb-portal/index.html`, a single self-contained page with all four steps, DE/EN, and sample data in localStorage. In `bb-pack/`: the four screens at 1x and @2x, `DEMO.md` (the click path), and `CONTENTS.md`.
- **Not built yet:** wiring to the real engines (reco, pitch, transitions, action queue, Gmail), the demo DB (P1), the action-queue engine fix (P5) and real connection checks (P6). The full plan above still stands for those. The portal's structure (`data-col`, `data-step`, input names) is ready for the HTTP smoke in P2.
