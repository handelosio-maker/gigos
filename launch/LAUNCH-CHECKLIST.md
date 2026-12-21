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

## Blocked on you (nothing here is published or sent)

- [ ] **Claude CLI login expired.** Run `claude` in a terminal and sign in before
      you record, or the live proposal step fails on camera. Demo-mode Studio
      works without it.
- [x] Repo: github.com/Pranav-Patil-Solutions/gigos (private, branch
      `launch/linkedin-prep` pushed). Placeholders replaced. Still to do: merge to
      `main` (the install URL points at `main`) and flip the repo to public before
      the first post.
- [x] Personal details out of the code: `lib/pitch/generate.ts` now reads `name`
      and `profilePath` from `gigos.profile.json`. Set `profilePath` to your résumé
      HTML in your own `gigos.profile.json` before the next live proposal run.
- [ ] Fill the `<brackets>` in the posts with real numbers. Post 3 needs an
      actual timed Ollama run; Ollama is not installed on this Mac today.
- [ ] Record the video from `launch/DEMO-VIDEO-SCRIPT.md`. Never show :3313.
- [ ] Merge `launch/linkedin-prep` into `main` once you've looked at the screens.

## Not for this launch (parked)

- Hosted click-through demo or waitlist page: you chose video + DM, so no deploy.
- The action-queue watchdog for `won → paid` deadlines (EVOLUTION #10) still
  only fires on the `delivered, not paid` case shown in the demo.
- German copy in the portal still needs a native read.
