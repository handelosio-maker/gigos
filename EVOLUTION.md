# EVOLUTION — Gigos (GIGOS-001)

Permanent deltas from bugs/missteps during the build. House rule: every incident
becomes a rule applied in-session, not just a fix.

## 2026-07-18 — Phase 0

1. **Fork edits silently reverted before first commit.** Six sed-edited files
   (proxy.ts, drizzle.config.ts, lib/db/index.ts, .gitignore, app/layout.tsx,
   components/app-shell.tsx) reverted to pristine source copies (original mtimes
   preserved) minutes after verified edits; package.json/.env.example survived.
   Syncthing ruled out (only syncs ~/AsusSync + Obsidian Vault). Cause unknown.
   **Rule: `git init` + commit the pristine fork BEFORE any edits, and re-verify
   `git status` at every phase gate — never rely on an uncommitted working tree
   as the only copy of work.**

2. **rsync exclude leak.** `--exclude='.env*'` still delivered `.env.example`
   into the fork (and `convert-scale-energy-pdf.mjs` vanished vs. source).
   **Rule: after any filtered copy, diff the actual file list against the
   exclude list (`ls -a` audit) instead of trusting the flags.**

## 2026-07-18 — Phases 1–4 + verify + ship gate (build completed)

3. **Big-bang schema rename would have risked a broken app by morning.** For an
   unattended overnight build, chose a **semantic overlay** instead: keep the
   `applications` table + all Status enum KEYS, remap only labels/vocab/colors/
   seed/analytics. Result: the inherited engine + full test suite kept working.
   **Rule: overnight/autonomous reskins → overlay first (ship + tests green),
   internal purity later.** (The "silent revert" of Phase-0 files did NOT recur
   this session — committing the fork early, per rule #1, protected the work.)

4. **12 tests failed after the overlay — all encoded the OLD job taxonomy**
   (buckets engineer/ops/marketing, "Language unknown", golden "Ops lane"
   why-lines). Not engine bugs — fixture vocabulary drift.
   **Rule: a domain-vocabulary change is a test-fixture change. Re-mirror golden
   tests; preserve numeric goldens by choosing new fixtures with the same
   token-frequency/bucket-weight shape rather than weakening assertions.**

5. **Magic-string coupling:** posting-expired activity title is written in
   `posting-check.ts` and parsed in `timeline.tsx`. **Rule: when relabeling a
   string that is both produced and consumed, grep all producers+consumers and
   change together.** (code-reviewer confirmed the two now match byte-for-byte.)

**Ship gate:** code-reviewer → 0 blockers (schema/enum consistency, seed validity,
magic-string match, scoring math untouched, "In budget" filter live). `next build`
clean · `npm run test` 102/102 · all 6 routes HTTP 200 on seeded DB.
No-failure note: constants/action-queue/reco/analytics overlay edits passed tsc on
first checkpoint each phase.

## 2026-07-18 — Real §3 domain remap (terminal session, after ownership handover)

6. **Two sessions, one repo — resolved by decision + import.** Pranav chose this
   session as build owner; the panel session's completed overlay build was
   imported as a commit (its labels/seed/tests kept) and the real §3a/§3b remap
   was built on top instead of discarding or blindly merging.
   **Rule: when parallel agent work is discovered, stop writes, wait for idle,
   commit the other agent's work verbatim, then diverge — never interleave.**

7. **zsh does not word-split `$FILES`.** A `for f in $FILES` bulk-sed loop
   passed the entire newline-joined file list as ONE filename ("File name too
   long") — the sweep ran zero times; only the verification grep caught it.
   **Rule: in zsh, iterate file lists with `| while IFS= read -r f` (or
   `${(f)VAR}`), and always re-grep after a bulk edit.**

8. **`server-only` blocks unit-testing server-module logic.** transitionPatch
   lived in lib/actions.ts (imports ./db → server-only) and vitest failed at
   import time. **Rule: keep pure decision logic in pure modules (now
   lib/transitions.ts) so the §3b stamping rules stay directly testable.**

## 2026-09-25 — Real data refresh (Gmail sweep, 10 weeks after the last fill)

9. **The typecheck gate was red on committed code.** `scripts/fill-real.ts`
   shipped in `83e21b2` with a TS2339: its `timeline` literals are
   heterogeneous (some entries carry `body`, some don't), so TS widened them to
   a union without the key and `ev.body` stopped type-checking. It went in
   because the phase gate was run before that script was written, and never
   re-run after. Fixed here by narrowing with `"body" in ev`.
   **Rule: the gate runs on the tree you are about to commit, not on the tree
   you gated an hour ago — re-run `tsc --noEmit` after the last file lands.
   And read tsc's exit code, never `| tail`'s.**

10. **The Action Queue goes blind the moment a gig is won.** `buildActionQueue`
    inherits Job Scout's apply-centric lifecycle: its four rules only cover
    `sourced`/`to_bid` (kit_ready, closing) and `proposal_sent`/`in_discussion`
    (overdue). Gigos' pipeline runs four statuses further — `won → in_progress
    → delivered → paid` — so a `won` gig with an overdue `next_action` surfaces
    nowhere on /command. This refresh added exactly that case (WAYUP: contract
    promised 2026-09-14, still unsent) plus a 10-week-stalled `in_progress`
    card (Stone Galleriem), and neither produces an action card. The delivery
    and getting-paid half of "brief to paid" has no watchdog.
    **Rule: a pipeline status that can carry `next_action_due` must have an
    Action Queue rule that can fire on it — otherwise the deadline is
    decorative. Logged as the next engine ticket, NOT fixed here (engine change
    is outside a data refresh and needs its own tests + gate).**

## 2026-12-11 — B&B-format portal (6 pm hand-over)

11. **A global named `top` silently blanked the page.** `function top()` collided with
    `window.top` (non-configurable), so the whole script threw at parse time and the
    portal rendered empty. The file:// preview showed it as "no content", not as an error;
    only serving over http surfaced the SyntaxError in the console.
    **Rule: in inline browser scripts never name globals after `window` properties
    (top, name, status, parent, length, self, origin); and always smoke a static page over
    http with console capture, not as a file preview.**

12. **Filter counts read the closure, not the argument.** `cnt(k)` swapped `S.filter`
    but `inF` had captured the old value in a `const`, so every tab showed "6". Caught
    only on the screenshot. **Rule: a predicate reused for counts takes the filter as a
    parameter; and every counter on a demo screen is checked against the list it counts.**

13. **The dev server kept serving the old stylesheet after a token rewrite.** A scripted
    edit to `app/globals.css` triggered no recompile on the long-running `next dev`
    (localhub), so the page showed the new component colours on the old dark tokens —
    half-themed, and easy to mistake for a bad edit. **Rule: after a theme/token change,
    check the served CSS (`curl` the stylesheet and grep one token) before judging the
    result; restart `next dev` if it is stale.**

14. **Next 16 refuses a second `next dev` in the same folder.** The demo server on :3314
    exited with "Another next dev server is already running" because it shared `.next`
    with the real one on :3313. **Rule: any second dev instance of an app gets its own
    `distDir` (here `NEXT_DIST_DIR=.next-demo`), and a background server's exit status is
    read before its screenshots are trusted. The first demo screenshots were silently
    of :3313.**

15. **Demo artifacts must not share real storage.** Demo Studio runs wrote proposals into
    the real `pitches/` folder. **Rule: demo mode isolates every write target (DB,
    artifact dir, build dir) through env, and its reset script clears each of them.**

## 2026-12-21 — Launch prep (GigOS as a skill)

16. **The demo had two proposal paths and only one was demo-safe.** Studio used the
    `PITCH_DEMO` template, but the gig card's Regenerate button still called the real
    `/api/pitch/[id]` → Claude CLI, which failed on an expired login. Found by curling
    the route, not by clicking. **Rule: a demo-mode switch is applied at the transport
    (`lib/llm-cli.ts`) or at every route that reaches it; grep for the engine's
    callers before declaring demo mode complete.**

17. **The Next dev-tools badge was in every screenshot.** It sat on the sidebar footer
    at 1440×900 and was mistaken for an app element. `devIndicators: false`.
    **Rule: before capturing launch screens from `next dev`, turn the dev overlay off.**

18. **Portal screenshots were four copies of step 1.** The portal kept its step in
    localStorage and ignored `?step=`, so the headless capture of four URLs produced
    identical files (same byte size, which is how it was caught). **Rule: when a
    capture loop writes N files, compare sizes/hashes before trusting them; and a
    demo surface honours its documented URL parameters.**

19. **Hardcoded lane.** `fetch-live-gigs.ts` carried Pranav's keywords and rate floor
    in code, so the "works for any freelancer" claim was not true. Moved to
    `gigos.profile.json`. **Rule: anything a second user would change lives in a
    profile file, never in a script constant.**

## 2026-12-22 — Setup & Market, Phase A (engine + terminal door)

20. **A rename that shadows an import passes `tsc`.** Replacing the local `bidder`
    object with the imported `bidder()` function left two `bidder.name` reads; TypeScript
    accepted them because every function has a `.name`, so proposals would have been
    signed "bidder". Caught by grepping the old identifier after the edit. **Rule: after
    renaming or removing a local that an import now shadows, grep the old identifier
    before trusting the typecheck.**

21. **Piped answers were lost while the CLI awaited the network.** `readline/promises`
    only captures a line while a `question()` is pending; answers piped in all at once
    arrived during `await fetchMarket()` and were dropped, so the walk-through hung at
    "Pick 3". Replaced with a line-buffering prompter that also fails cleanly on EOF.
    **Rule: an interactive CLI that must also run from a script buffers its input; test
    it once with `printf … |` before calling the interactive path done.**

22. **The plan asserted a numeric identity that did not hold.** "Reproduces today's
    numbers exactly" was wrong once the confirmed default budget weight (25) replaced the
    old 20; the reco goldens moved by one or two points. The spec's decision won and the
    goldens were re-derived with their arithmetic in comments. **Rule: a plan that claims
    old and new formulas agree names the inputs that make them agree, or the gate
    re-derives the goldens from the spec instead of patching the code to match them.**

## 2026-12-22 — Setup & Market, Phase B (bands inside the app)

23. **The smoke marker was on a component Discover never renders.** The plan put
    `data-fit-band` on `FitChip`; Discover's rows draw their band with their own helper,
    so the first `curl | grep` found 0. The marker moved onto the row and the detail
    pane (the elements a person actually sees). **Rule: before writing a smoke assertion
    against a page, grep that page's components for the element the assertion targets.**

24. **Swapping the profile file is not the user's path.** Pointing the demo at a copy
    with cut-offs 90/80 moved every Discover band (derived live) but none on the Board,
    whose bands are stored and re-derived only by the save path (`applyProfileToDb`).
    The gate then ran `npm run setup -- --cutoffs 90,80 --yes` against demo.db: 12 gigs
    re-banded, 8 strong → 0. **Rule: a gate exercises the path a user takes (save), not
    an env swap that skips its side effects; and a stored value needs its own check.**

## 2026-12-22 — Setup & Market, Phase C (the app door)

25. **A pure helper lived next to `node:fs`.** The Setup wizard (a client component)
    needed `laneFromPick`/`upsertLane`, which sat in `lib/profile.ts` beside
    `readFileSync`; a client bundle cannot resolve `node:fs`. Split the shape and the
    pure helpers into `lib/profile-shape.ts`, re-exported from `lib/profile.ts`.
    **Rule: keep types and pure helpers in a module with no Node imports from the
    start; file I/O gets its own module that re-exports them.**

26. **A route file exported a constant.** `app/api/setup/market/route.ts` exported
    its offline message; Next's route type check accepts only handler exports and
    would have failed `next build`. Caught by review before the build.
    **Rule: a `route.ts` exports handlers only; shared copy lives in `lib/`.**

27. **Verifying the app door would have re-banded the real database.** `npm run dev`
    with only `GIGOS_PROFILE` swapped still points `applyProfileToDb` at `gigos.db`;
    a valid save from the browser walk-through would have rewritten real bands.
    Phase C verification ran with `DATABASE_URL` on a seeded throwaway copy and
    checksums of `gigos.db` and `gigos.profile.json` before and after.
    **Rule: a verification server gets every writable target (DB, profile,
    artifact dir) redirected, and the gate checks the real files' hashes.**

## 2026-12-22 — Setup & Market, final review

28. **Two matchers, one rule, applied to one.** The spec's start-of-word rule went into
    `matchesKeyword` (scoring) but the lane buckets kept a plain substring regex, so
    the AI lane's query `ai` claimed "Email newsletter" and "Maintain our theme" in
    reco's lane share and Insights. The fresh reviewer caught it; a lookbehind on the
    bucket regex fixed it. **Rule: when a spec states a matching rule, grep for every
    place a title or text is matched and name them in the plan; one primitive, or one
    test per matcher.**

29. **"First save" was treated as "nothing to apply".** `fitChanged(null, next)` returned
    no work, so a user with an existing database and no profile file saved new
    cut-offs and kept stale stored bands. The baseline for a first save is the
    defaults the database was scored with. **Rule: a diff-driven side effect compares
    against what the data was last computed with, never against "nothing".**

30. **A local server still has a browser in front of it.** The profile-writing route
    accepted any `text/plain` POST (no CORS preflight), so a page open in the same
    browser could rewrite `gigos.profile.json`, including `profilePath`, which the
    proposal writer reads. Fix: JSON only plus Origin / Sec-Fetch-Site checks.
    **Rule: every route that writes a file or the database gets the same-origin guard,
    even on localhost.**

31. **One unreadable file took the whole app down.** The root layout read the profile
    and threw, so a corrupt `gigos.profile.json` blanked every page including /setup,
    and both doors refused to overwrite it. Pages and actions now read defaults plus
    the error (shown on /setup); both doors replace an unreadable file and re-apply
    the database in full. **Rule: a config file the app reads on every request is read
    through a safe reader that returns defaults plus the error, and the page that
    edits it can always overwrite it.**

## 2026-12-22 — First run and the Pro plan rules (Phase 1)

32. **A synchronous spawn starved the test's own server.** The CLI test served a
    Freelancer double from the vitest process and ran the CLI with `spawnSync`; the
    child's request hung 15 s because the parent's event loop was blocked. Switched those
    tests to an async spawn. **Rule: a test that serves an HTTP double in-process never
    blocks its own event loop while the subject runs.**

33. **A URL flag lost between steps.** The wizard derived `first` from the search params,
    and step navigation rebuilt the query without it, so the first-run save never fetched.
    Found in the browser walk, not by a test. **Rule: when a page's mode lives in the URL,
    every in-page navigation carries it, and the walk-through covers the whole flow, not
    the first screen.**

34. **A four-spawn test tripped vitest's 5 s default under the full suite.** Green alone,
    red in the suite. **Rule: a test file that spawns processes sets its own timeout.**

35. **The relocated env file was written but never read.** Tests pointed the key writer at
    `GIGOS_ENV_FILE`; the next CLI run loaded `.env.local` from the cwd and saw no key.
    **Rule: an override that moves a file applies to every reader and writer of it, and the
    test round-trips through a fresh process.**

## 2026-12-22 — First run and the Pro plan rules, final review

36. **The installer defeated the feature it was meant to feed.** `install.sh` copied the
    example profile (a Shopify lane), so an installer user never saw the first-run
    flow; the gate had only tested a bare clone. Now nothing is copied and setup writes
    the profile. **Rule: a gate starts from the state the installer leaves behind, not
    from a clean clone.**

37. **"Unreadable" was folded into "missing".** The first-run redirect treated a profile
    with a typo as "no lane" and sent every page to Setup, undoing rule 31. The proxy
    now distinguishes lane / none / unreadable and redirects only on none. **Rule: a
    file read has three outcomes, and a redirect may fire on exactly one of them.**

38. **Loading an env file loaded someone else's variables.** The scripts' new env loader
    took every variable from `.env.local`, so a Turso or `DATABASE_URL` line there could
    redirect a setup run, a demo, or a test that spawns the CLI. The loader now takes
    `GIGOS_*` only. **Rule: a convenience loader whitelists the keys it is for.**

39. **A grace period that nobody tried to use still expired.** Pages read the license
    cache without calling the service, so a paying user who had not fetched for a week
    was shown the free gate although nothing had failed. The cache now records failed
    attempts and the grace clock runs only after one; pages kick off a background
    re-check when the cache is stale. **Rule: an "unreachable" judgement needs a recorded
    attempt; a read path that never attempts must not pass that judgement.**

## 2026-12-22 — GigOS Pro service, final review of the code tasks

40. **Webhook state copied from event snapshots.** Stripe guarantees neither order nor
    single delivery; a retried "active" update after a cancellation would have revived a
    key for good, and "paused" mapped to the terminal state. Now `canceled` is terminal in
    the store, `paused` is `past_due`, and subscription events mirror the live
    subscription when Stripe can be asked. **Rule: a webhook never writes a status it
    only read from the event; terminal states are enforced in the store, not the
    handler.**

41. **"Not found" and "failed" were the same null.** Every Stripe lookup error became
    "no session", the webhook answered 200 "ignored", and a paid order would have gone
    quiet with no retry. Only `resource_missing` is null now; everything else throws
    and the route answers 500. **Rule: a lookup returns null for one named condition
    and throws for the rest; the caller's 200 must mean "done", never "gave up".**

42. **Any checkout on the Stripe account would have issued a key.** The account may sell
    other things; sessions now carry `metadata.product = gigos_pro` and retrieval
    requires it. **Rule: a webhook that spans an account filters for its own product
    before it acts.**

43. **A file-extension exemption let app routes through under the service role.**
    `/api/pitch/1/proposal.pdf` matched the "static file" regex and reached a route
    that opens the SQLite client. Only root-level files and `/_next/` are exempt now.
    **Rule: an allow-list of paths beats a pattern that guesses what a file is.**

44. **The invoice event's shape changed under the code.** Stripe moved
    `invoice.subscription` to `invoice.parent.subscription_details.subscription` in
    2025; the handler and its test used the old shape and passed. **Rule: when an SDK is
    pinned, write the webhook test from the installed types, not from memory.**

## 2026-12-24 — Pranav's own first run of setup

45. **A lane never searched its own word.** The trend list leaves the lane's word out on
    purpose (every earner has it), and the fetch asked only for the three picks, so a
    Shopify lane with three listed skills kept 3 or 4 gigs and none were about Shopify.
    Every test passed because each one picked trends that already contained the word.
    The fetch now always asks for the lane's word first. **Rule: check a search feature
    against live data with the choices a new user would really make, and count how many
    results are about the thing they chose.**

46. **"1,2" at the lane question got "Pick a number 1–13".** Setup takes one lane at a time
    and offers the next at the end, but never said so. **Rule: when an answer is
    reasonable but arrives too early, the reply says where it belongs.**
