# Gigos — build handoff (2026-07-18)

**What Gigos is:** a personal freelance-gig command center, built by forking
`~/scout-dashboard` (Job Scout) and reskinning it from job-hunting to freelancing.
Same stack, same "Aurora Signal" dark design system, same shell/pages/keyboard model.

**Dev:** `cd ~/gigos && npm run dev` → http://localhost:3313 (Job Scout owns 3312).
DB: local `gigos.db` (SQLite/libSQL), Turso-ready. Basic-auth via `proxy.ts` (off
locally; set BASIC_AUTH_USER/PASS to gate). `npm run db:migrate` then `npm run db:seed`.

## Strategy used — semantic overlay (read this first)
To ship a *working, tested* product overnight rather than a half-renamed broken one,
I did NOT rename internal symbols. The DB table stays `applications`, columns stay
`company / roleTitle / germanReq / salaryRange / resumeVariant / coverPath`, and the
Status enum KEYS stay `to_apply|applied|screening|interview|offer|rejected|withdrawn|
expired_missed`. Only **labels, colors, vocabulary, seed data, analytics semantics**
were remapped. The overlay mapping (engine key → freelance meaning):

| engine key      | Gigos label     | column `company`→ Client · `roleTitle`→ Gig title |
|-----------------|-----------------|----------------------------------------------------|
| to_apply        | To bid          | `germanReq` → Budget fit (none=In budget · bonus=Flexible · de_en=Tight · native=Below rate · unknown=Budget unclear) |
| applied         | Proposal sent   | `salaryRange` → Budget / rate                      |
| screening       | In discussion   | `applyUrl`→Proposal URL · `jdUrl`→Brief URL        |
| interview       | Shortlisted     | `resumeVariant`→Pitch variant · `coverPath`→Proposal PDF |
| offer           | Won             | `appliedAt`→Proposal sent · `firstResponseAt`→First reply |
| rejected        | Lost            | `scoutJobs` table → "scout gigs" (Discover feed)   |
| withdrawn       | Withdrawn       |                                                    |
| expired_missed  | Ghosted         |                                                    |

This is invisible to users (UI shows only freelance nouns) and is why the whole
existing engine + test suite keeps working. `lib/constants.ts` header documents it.

## DONE (verified)
- Phase 0: fork, config rename (name `gigos`, port 3313, `gigos.db`, proxy realm "Gigos", fresh `.env.example`).
- Phase 1: `lib/constants.ts` overlay — STATUS_META labels/colors, SOURCES→freelance
  platforms, GERMAN_REQ_META→budget-fit, ROLE_BUCKETS→gig types, SEARCH_SOURCES/QUERIES,
  SCOUT_SCORING_PROMPT rewritten for freelance-gig scoring.
- Phase 2: copy remap across app-shell (nav "Client Inbox"/"Proposal Studio", brand
  "Gigos · Freelance OS"), command, triage (Discover), pipeline (Board), a/[id] detail,
  application-sheet, job-board, timeline, inbox-sync, check-postings, chips (label-driven).
- Phase 3: Proposal Studio UI — studio page, studio-form, kit-card, kit-grade all speak
  proposal/brief/pitch. (⚠ see DEFERRED.)
- Phase 4: Insights — analytics page (Win funnel, Reply/Win rate, Platform performance,
  Gig-type + Budget-band outcomes, "Why gigs are lost"), rejection card, source-table,
  fit-outcome chart labels.
- Seed: 9 demo gigs across every column (Nordic Skincare in-discussion, Studio Hölm +
  Kettle proposal-ready, Aperture/Vanta proposal-sent, Rello shortlisted, Bloom won,
  Kanto lost, Peppy GHOSTED for the "expired before you bid" banner) + 4 Discover gigs.
- Tests updated to the freelance taxonomy: `npm run test` → **102 passed**.
- **`next build` clean** (21 routes + middleware, TypeScript OK). All 6 routes serve
  HTTP 200 against the seeded DB with correct freelance vocab (smoke-tested).
- Committed at `ce17e4a` (fresh git repo, local only — no remote).

## DEFERRED / OPEN (next session)
1. **Proposal Studio LLM prompts (`lib/kit/generate.ts`, `grade.ts`, `refine.ts`) still
   generate a CV + cover letter, not a proposal.** The Studio *UI* says "proposal", but
   the underlying generation pipeline (which only runs on-demand via the Mac `claude -p`
   CLI with a base résumé in `kits/`, so it's untested by build/CI) still writes CV
   artifacts. Rewrite these prompts to produce a client proposal (clarity · relevance ·
   pricing · scope · CTA rubric — the grade subscore *labels* are already relabeled).
   Do it carefully: `pdf.ts` and the grade-schema contract depend on the output shape.
2. **Internal symbol rename (optional).** If you ever want clean internals, rename
   `applications`→`gigs`, `company`→`client`, etc. via a schema migration + tsc-gated
   sweep. Not required for the product to work; purely cosmetic in code.
3. `README.md` still the create-next-app boilerplate; `docs/` + `drizzle/` migration
   comments still reference JOBDASH tickets (harmless).
4. No `TURSO_*` / prod deploy wired — local-only so far.

## Gotchas
- `germanReq` is a raw text column; it now carries budget-fit keys. `job-board.tsx`'s
  "In budget" filter matches on tone `"In range"` — keep GERMAN_REQ_META tones in sync.
- Ports: Gigos 3313, Job Scout 3312 — never run both `db:seed` against the same file.
- The posting-expired activity title is a magic string shared by `posting-check.ts`
  (writer) and `timeline.tsx` (reader) — they must stay byte-identical.
