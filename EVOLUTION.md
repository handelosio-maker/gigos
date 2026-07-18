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
