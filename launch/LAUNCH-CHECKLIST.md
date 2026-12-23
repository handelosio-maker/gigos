# GigOS launch checklist — 21 Dec 2026

## Done in this pass (branch `launch/linkedin-prep`)

- [x] Rebranded to plain **GigOS** (app title, sidebar mark, footer, portal top bar,
      German strings). No Brains&Bots reference left in app, lib, portal or pack.
- [x] **Installable as a skill**: `skills/gigos/SKILL.md` + `scripts/install.sh`
      (clones or updates `~/gigos`, installs, migrates, writes `gigos.profile.json`,
      symlinks the skill into `~/.claude/skills/gigos`). Dry-run passed with a
      temporary HOME.
- [x] **Your own domain**: `gigos.profile.example.json` → `gigos.profile.json`
      (skills with weights, off-lane words, search queries, budget floor). The live
      Freelancer pull reads it instead of hardcoded keywords.
- [x] **Your AI or a local LLM**: `GIGOS_LLM=claude|ollama|openai` in
      `lib/llm-cli.ts`; every engine goes through it. 4 new tests.
- [x] Demo mode hardened: the gig card's Regenerate button now uses the instant
      template too (it was reaching for the Claude CLI and failing).
- [x] Portal opens on `?step=find|proposal|track|connection`.
- [x] Three seed client names that echoed real companies renamed
      (Aperture Labs → Kestrel Labs, Vanta Health → Verdel Health, Lumen AI → Quillo AI).
- [x] 10 launch screenshots at 1440×900 @2x in `launch/screens/`.
- [x] Video script and 3 LinkedIn posts drafted (this folder).
- [x] Gate: `tsc` 0 · vitest 131/131 · demo server up on :3314 · live pull 49→10.

## Done on 22 Dec (Setup & Market, same branch)

- [x] **Setup, two doors**: `npm run setup` (no server; every answer also a flag,
      so the skill never picks for you) and `/setup` in the app. Lane (12 + Other)
      → top 10 earners on Freelancer.com + the skills they share → pick 3 trends →
      weights `skills 50 · budget 25 · competition 10 · engagement 5 · platform 10`
      and cut-offs `75 / 50` → rates. Writes `gigos.profile.json` v2 (lanes); a v1
      file keeps working until then.
- [x] **One weight set, one band rule**: the live-gig scorer and Discover's re-sort
      read the profile's weights; every chip, filter and the Board read its cut-offs;
      saving re-bands gigs and re-scores open briefs. Start-of-word keyword matching
      (`ai` no longer hits "email").
- [x] **Lanes replace the hard-coded gig buckets** in reco and Insights; the fetch
      keeps 10 per lane; a **Market card** on Discover with "Fetch live gigs".
- [x] Demo runs on `scripts/demo.profile.json` (Shopify lane, recorded market) with
      `/setup` read-only; never reads or writes your profile.
- [x] Gate: `tsc` 0 · vitest 163/163 · live setup + fetch on a throwaway DB · demo
      :3314 `/setup` read-only, Market card up, POST profile → 403 · screens re-shot
      (`launch/screens/gigos_07-setup.png` added).

## Done on 22 Dec, later (first run + the Pro plan rules, switch off)

- [x] **First run**: with no lane saved, every page goes to `/setup?first=1` (a welcome
      header), saving fetches the first gigs and lands on Discover. `npm run setup` asks
      "Fetch your first 10 gigs now?" (`--fetch` for scripts) and creates the database if
      it is missing.
- [x] **Plan rules, behind one switch** (`lib/pro.ts`, `UNLOCK_URL` empty = off, which is
      how it ships): Free = 1 lane, 10 gigs per lane; Pro = unlimited lanes, 50 per lane.
      While off, everyone keeps today's behaviour exactly. On: the terminal and the API
      refuse a second lane without a key (402), Setup grows a Key step, Discover and the
      Market card carry one gate line. `GIGOS_UNLOCK_URL` flips it for a trial.
- [x] **Key slot**: `npm run setup -- --key gk_…` and Setup → Key write `GIGOS_KEY` into
      `.env.local`, check it against the license service (24 h cache, 7-day grace), and
      fall back to Free with a plain reason. No key → no network call, ever.
- [x] Post 2 carries one line: "A paid tier for more lanes is coming; the free skill stays
      free and local."
- [ ] **Phase 2** (after the launch): the license service, Stripe, the legal pages, the
      switch — `docs/superpowers/plans/2026-12-22-gigos-first-run-pro.md`, Tasks 7–13.
      Task 7 lists what only you can provide (domain, Stripe with Tax, Postgres, operator
      details).

## Blocked on you (nothing here is published or sent)

- [ ] **Claude CLI login expired.** Run `claude` in a terminal and sign in before
      you record, or the live proposal step fails on camera. Demo-mode Studio
      works without it.
- [x] Repo: github.com/handelosio-maker/gigos (transferred there from Pranav-Patil-Solutions on 23 Dec, public since 23 Dec; branch
      `launch/linkedin-prep` pushed). Placeholders replaced. Still to do: merge to
      `main` (the install URL points at `main`) and flip the repo to public before
      the first post.
- [x] Personal details out of the code: `lib/pitch/generate.ts` now reads `name`
      and `profilePath` from `gigos.profile.json`. Set `profilePath` to your résumé
      HTML in your own `gigos.profile.json` before the next live proposal run.
- [ ] Fill the `<brackets>` in the posts with real numbers. Post 3 needs an
      actual timed Ollama run; Ollama is not installed on this Mac today.
- [ ] Record the video from `launch/DEMO-VIDEO-SCRIPT.md` (0:35 now shows
      `npm run setup -- --market shopify`). Never show :3313.
- [ ] Merge `launch/linkedin-prep` into `main` once you've looked at the screens
      (the first merge happened on 21 Dec; the Setup & Market commits are not on
      `main` yet).
- [ ] Run `npm run setup` once on your real GigOS so your profile becomes v2 with
      your lane and trends (today it is still the v1 file, upgraded in memory).

## Not for this launch (parked)

- Hosted click-through demo or waitlist page: you chose video + DM, so no deploy.
- The action-queue watchdog for `won → paid` deadlines (EVOLUTION #10) still
  only fires on the `delivered, not paid` case shown in the demo.
- German copy in the portal still needs a native read.
