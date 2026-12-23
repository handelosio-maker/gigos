#!/usr/bin/env bash
# GigOS installer: one command, your machine, no account.
#   curl -fsSL https://raw.githubusercontent.com/handelosio-maker/gigos/main/scripts/install.sh | bash
# or, inside a clone:  bash scripts/install.sh
set -euo pipefail

GIGOS_HOME="${GIGOS_HOME:-$HOME/gigos}"
REPO="${GIGOS_REPO:-https://github.com/handelosio-maker/gigos.git}"

say() { printf '\033[1;33m▸\033[0m %s\n' "$*"; }

need() { command -v "$1" >/dev/null 2>&1 || { echo "GigOS needs $1. Install it and re-run."; exit 1; }; }
need git; need node; need npm
node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' \
  || { echo "GigOS needs Node 20 or newer (you have $(node -v))."; exit 1; }

if [ -f "$(dirname "$0")/../package.json" ] && grep -q '"name": "gigos"' "$(dirname "$0")/../package.json"; then
  GIGOS_HOME="$(cd "$(dirname "$0")/.." && pwd)"
  say "Using this clone at $GIGOS_HOME"
elif [ -d "$GIGOS_HOME/.git" ]; then
  say "Updating $GIGOS_HOME"
  git -C "$GIGOS_HOME" pull --ff-only
else
  say "Cloning into $GIGOS_HOME"
  git clone --depth 1 --branch "${GIGOS_BRANCH:-main}" "$REPO" "$GIGOS_HOME"
fi
cd "$GIGOS_HOME"

say "Installing dependencies"
npm install --no-audit --no-fund --loglevel=error

if [ ! -f gigos.db ]; then
  say "Creating your local database (gigos.db)"
  npx tsx scripts/migrate.ts
else
  say "Keeping your existing gigos.db"
fi

[ -f .env.local ] || cp .env.example .env.local
# gigos.profile.json is written by `npm run setup` (your lane, your trends); nothing is copied here,
# so the app's first open lands on the lane question instead of someone else's example.

# Register the skill with Claude Code if it is installed, so "find me gigs" just works.
if command -v claude >/dev/null 2>&1; then
  mkdir -p "$HOME/.claude/skills"
  ln -sfn "$GIGOS_HOME/skills/gigos" "$HOME/.claude/skills/gigos"
  say "Registered the gigos skill with Claude Code (~/.claude/skills/gigos)"
  BRAIN="Claude Code (your subscription, no API key)"
else
  BRAIN="set GIGOS_LLM=ollama or GIGOS_LLM=openai in .env.local (see README)"
fi

cat <<EOF

  GigOS is installed at $GIGOS_HOME
  Brain: $BRAIN

  Next:
    1. cd $GIGOS_HOME && npm run setup      → four questions: your lane, 3 trends
       from its top 10 earners, what counts as a fit, your rates.
       (Then put your name and résumé path in gigos.profile.json so proposals sign as you.)
    2. npm run dev                          → http://localhost:3313
       or try it on fictional data first:  npm run demo → http://localhost:3314
    3. In Claude Code, from any folder: "find me gigs" / "write a proposal for …"

  Nothing is sent on your behalf. Ever.
EOF
