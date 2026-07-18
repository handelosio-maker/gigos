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
