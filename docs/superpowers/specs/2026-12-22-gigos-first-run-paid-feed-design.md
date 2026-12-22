# GigOS first run and the paid feed: lane first, 10 gigs free, a key for more

Date: 2026-12-22 · Status: draft for Pranav's approval · Branch: `launch/linkedin-prep` · Builds on `2026-12-21-gigos-setup-market-design.md` (shipped the same day).

## Intent and the why

A new user's first moment with GigOS should be "what's your lane?", and the
answer should fill the whole app for that lane before they do anything else.
That is the preview: real top earners, real briefs, their own Discover.

GigOS stays what the launch says it is: a free, local skill with no account.
What is sold is more of the one thing people run out of: gigs. Ten live gigs
per lane per fetch are free and come straight from Freelancer.com to the
user's machine. A paid key unlocks more lanes and up to 50 gigs a lane,
served by a small GigOS feed Pranav hosts and meters by key. Free users never
talk to that server, so "nothing leaves your laptop" stays true for them.

## Goals

1. **First run** (both doors): with no lane saved, the app opens on Setup
   step 1 until one is; saving fetches the first 10 gigs and lands on
   Discover. The terminal flow already asks lane first; it gains "fetch now".
2. **A plan the app knows**: free = 1 lane, 10 gigs per lane per fetch, read
   from Freelancer directly; Pro = unlimited lanes, up to 50 gigs per lane per
   fetch, read from the GigOS feed with the key. Both doors show the same one
   line where the limit bites and link to the checkout.
3. **A key slot** in Setup (fifth field) and `npm run setup -- --key`, stored in
   `.env.local`, validated against the feed, with a plain message when it is
   missing, invalid or lapsed (the fetch then falls back to free).
4. **The feed service**: the same codebase deployed once more on Vercel with
   `GIGOS_ROLE=feed`: a metered Freelancer proxy, a keys table in Postgres,
   Stripe Checkout (subscription, Stripe Tax), a webhook that issues and
   revokes keys, a success page that shows the key once.
5. **Honest copy**: the README, the skill and the posts get a "GigOS Pro"
   paragraph that says what the key buys and what the feed sees (the key and
   the lane's queries, nothing else).

## Non-goals

- Accounts, passwords or sessions in the local app. The key is the only
  credential and it lives on the user's machine.
- New gig sources. The paid feed is Freelancer only in this version; Upwork,
  Contra and Malt have no public API. "More gigs" means more of the same board.
- Server-side scoring. Weights, floors, off-lane words and the résumé never
  leave the machine; the feed returns raw briefs and the app scores them.
- Team plans, seats, usage dashboards, refunds UI. Stripe's hosted pages do
  what they do; the rest waits for a second paying user.

## Anti-goals

- A free user's fetch touching Pranav's server for any reason.
- A quota enforced only in the public code (the repo is public; the feed is
  the enforcement point).
- The gate getting in the way of the free product: no modal, no countdown, no
  nag on every page. One line where the limit is, and the terminal prints it
  once per fetch.
- Hardcoding a price, a plan name in six places, or a domain in code.

## Constraints (verified in the repo on 2026-12-22)

- Next.js 16.2 app router; `proxy.ts` is the request hook (Basic-auth gate on
  the hosted build; a no-op locally). It runs per request and can redirect.
- Hosted-variant precedent: eight routes already answer 501 when
  `SYNC_DISABLED=1` ("this deployment has no Claude CLI"); `BASIC_AUTH_*`
  gate the Vercel build. A role flag is the same pattern.
- The root layout reads SQLite (`getNavCounts`) and the profile on every
  request. A feed deployment has neither a SQLite file nor a profile.
- `lib/live-gigs.ts` fetches `…/projects/active/?query=…&limit=20` per lane
  query, de-duplicates, scores with `scoreBrief`, keeps `perLane` (10). The
  Freelancer API accepts `limit` up to at least 50 for this endpoint (to be
  re-verified in the plan's first task; if lower, the feed pages with `offset`).
- `.env*` is gitignored; `.env.example` is committed; `GIGOS_PROFILE`,
  `GIGOS_DEMO`, `GIGOS_MARKET_FIXTURE` are the existing switches.
- `npm run setup` writes the profile and applies the database; the app's
  `POST /api/setup/profile` does the same behind a same-origin guard.
- No Stripe, no Postgres client in `package.json` today. `drizzle-orm` is
  present (SQLite dialect); it also speaks Postgres.
- Pranav sells from Berlin: EU VAT applies; Stripe Tax handles it on Checkout.

## Approaches considered

1. **One app, two roles** (chosen): feed, webhook and checkout live in this
   repo as routes and pages that switch on with `GIGOS_ROLE=feed`, deployed
   once to Vercel from `main` with a Postgres table of keys. Locally they
   answer 404 and nothing changes. Shares the lane list and the Freelancer
   fetch; one test suite; one deploy. Cost: two small dependencies the local
   install does not use; the metering code is public like the rest.
2. A `feed/` app inside the repo with its own `package.json` and Vercel
   project: isolated, but it cannot import `lib/`, so the fetch and the lane
   list get copied and drift.
3. A separate private repo: keeps metering closed; a second repo, duplicated
   code, two pipelines for a solo launch.

Pranav picked 1.

## Decisions confirmed by Pranav (2026-12-22)

- GigOS stays a local skill; "sign up" is the first-run lane pick, not an account.
- Free: 1 lane, 10 gigs per lane per fetch. Key: more lanes, up to 50 per lane.
- Extra gigs come from a GigOS feed Pranav hosts, metered by key.
- The key is a Stripe subscription (Pranav is the merchant; Stripe Tax for VAT).
- First open with no lane → Setup step 1; saving fetches and lands on Discover.
- One app, two roles.

## The design

### Vocabulary

- **Plan**: `free` or `pro`. `lib/plan.ts` exports
  `FREE = { tier: "free", maxLanes: 1, perLane: 10, source: "freelancer" }`,
  `PRO = { tier: "pro", maxLanes: null, perLane: 50, source: "feed" }`, and
  `planFor(key: string | undefined)`: a key present means Pro *optimistically*;
  the feed is the judge at fetch time, and a rejected key drops that fetch to
  Free with a message. Pages never call the feed to render.
- **Key**: `gk_` + 32 random base62 characters, issued by the feed, stored on
  the user's machine as `GIGOS_KEY` in `.env.local` (never in the profile,
  which people may share).
- **Feed**: the hosted role. Its public URL is `GIGOS_FEED_URL` on the user's
  side (default: the production URL, set once in code when Pranav names the
  domain) and `NEXT_PUBLIC_SITE_URL` on the server side.
- **The gate line** (exact copy, both doors):
  `10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key.`
  followed by the checkout link in the app and the URL in the terminal.

### Local side

**First run.** `proxy.ts` gains a second job when `GIGOS_ROLE` is not `feed`:
for a page request (not `/api/*`, `/_next/*`, static files, `/setup`), if the
profile has no lanes, redirect to `/setup?first=1`. The profile is read with
`readProfileSafe()`; the read is cached per file mtime so it costs one `stat`
per request. In the demo this never fires (the demo profile has a lane).
`/setup?first=1` shows a welcome header ("Welcome to GigOS. Pick your lane;
everything else follows.") instead of the normal one and, after a successful
save, calls `POST /api/setup/fetch` and then goes to Discover, so the first
screen is the lane working. The terminal keeps asking lane first; after
saving it asks `Fetch your first 10 gigs now? (Y/n)`; `--fetch` does it
without asking (the skill passes it).

**Quota.** `lib/live-gigs.ts` takes `plan` and a `fetchProjects(query, limit)`
function. Free: today's Freelancer call with `limit=20`, keep 10, first lane
only (if the profile has more lanes than the plan allows, the extra lanes are
skipped and the gate line is printed once with "<label> and <n> more lanes
wait for a key"). Pro: `fetchProjects` calls
`GET {GIGOS_FEED_URL}/api/feed/projects?q=<query>&limit=50` with
`Authorization: Bearer <key>` and keeps 50 per lane across all lanes. The feed
returns the same project objects Freelancer does, so scoring, de-duplication
and the `scout_gigs` write are unchanged. A `401`/`402` from the feed, or no
answer, ends with the free behaviour and one line saying why ("Your GigOS key
was not accepted: <reason>. Fetched the free 10 for <first lane>."). The
result gains `plan` and `notice` so both doors can show it.

**Lanes.** Both doors refuse a second lane without a key: the terminal's
`--add` (and the interactive "Add another lane?") prints the gate line and
exits 1 (interactive: just says it and stops the loop); `POST /api/setup/profile`
answers `402 { ok: false, error: <gate line>, unlock: <url> }` when the saved
profile has more lanes than the plan allows; Setup step 1 greys the "Add a
lane instead" link and shows the line. An existing multi-lane profile (made
before this change) is not rewritten; it just fetches its first lane until a
key arrives, and Setup lists the others as "waiting for a key".

**Key slot.** Setup gets a fifth step, `5 Key` (`?step=key`), with one field
`input[name=gigos-key]`, a "Check" button that calls `GET /api/setup/key`
(which asks the feed's `/api/feed/key` and returns `{ ok, status, renewsAt }`),
and Save, which `POST /api/setup/key` writes as `GIGOS_KEY=…` into
`.env.local` (`lib/env-file.ts`: upsert one line, create the file if missing)
and sets `process.env.GIGOS_KEY` in the running server. The terminal:
`npm run setup -- --key gk_…` does the same and prints the validation result;
`--key ""` removes it. The step shows the plan in force ("Free: 1 lane, 10 gigs
per lane" / "Pro until <date>") and the gate line with the link when free. In
the demo the field is disabled with the usual notice.

**Where the gate line shows.** Discover: under the gig list when the plan is
free (one `<p data-gate>` with the link). Market card: trailing text on the
lane line when free ("· free: 10 per lane"). Setup step 1 and step 5 as above.
Terminal: once after the per-lane summary when free. Nowhere else.

### Service side (`GIGOS_ROLE=feed`)

**Role switch.** `lib/role.ts`: `isFeed()`. When true: the root layout renders
a bare document (no AppShell, no SQLite, no profile read); `proxy.ts` sends
every path that is not `/unlock*`, `/api/feed/*`, `/api/stripe/*` or a static
asset to `/unlock`; the app's own routes and pages are never reached. When
false (every local install): the feed routes and the unlock pages answer 404.

**Keys and metering.** Postgres from the Vercel Marketplace (the plan picks
the provider with the marketplace skill at build time), reached through
`FEED_DATABASE_URL` with `drizzle-orm/postgres-js`; schema in
`lib/feed/schema.ts`, migrations in `drizzle-feed/`, applied by
`npm run feed:migrate`. Tables: `feed_keys (key pk, email, stripe_customer_id,
stripe_subscription_id unique, status in active|past_due|canceled, created_at,
updated_at)` and `feed_usage (key, day, calls, pk (key, day))`. Keys are
stored in clear: they are low-value fetch credentials and the success and
recover pages must show them. Fair use: 300 feed calls per key per day (one
call = one query of one lane; a 5-lane, 3-query fetch is 15 calls); past the
cap the feed answers `429` with "fair-use cap reached, resets at midnight UTC"
and the app says so.

**Feed API.**
- `GET /api/feed/projects?q=<query>&limit=<n>` · `Authorization: Bearer <key>`
  → `200 { ok: true, projects: Project[] }` from Freelancer with
  `limit=min(n, 50)`; `401` unknown key; `402` key not active (status in the
  body); `429` cap; `503` Freelancer unreachable. One usage row increment per
  accepted call.
- `GET /api/feed/key` · Bearer → `200 { ok: true, status, renewsAt }` or
  `401`. No usage counted.
- Both set `Cache-Control: no-store`; no CORS headers (the local app calls
  from Node, not from a browser page).

**Stripe.**
- `/unlock` (page): product name "GigOS Pro", the price read from the Stripe
  Price object (`STRIPE_PRICE_ID`) so nothing is hardcoded, three lines of what
  it buys, and a "Subscribe" button that POSTs to `/api/stripe/checkout`.
- `POST /api/stripe/checkout`: creates a Checkout Session, `mode:
  "subscription"`, `automatic_tax: { enabled: true }`, billing address
  collection required (Stripe Tax needs it), `success_url:
  /unlock/success?session_id={CHECKOUT_SESSION_ID}`, `cancel_url: /unlock`.
- `POST /api/stripe/webhook`: verifies the signature with
  `STRIPE_WEBHOOK_SECRET`; `checkout.session.completed` → issue the key for
  the subscription (idempotent on `stripe_subscription_id`);
  `customer.subscription.updated` → mirror Stripe's status;
  `customer.subscription.deleted` → `canceled`; `invoice.payment_failed` →
  `past_due`. The key is also written into the subscription's metadata so
  Pranav can find it in the Stripe dashboard.
- `/unlock/success?session_id=`: retrieves the session server-side, issues the
  key if the webhook has not yet (same idempotent path), and shows it once
  with the two ways to use it: `npm run setup -- --key gk_…` and Setup → Key.
- `/unlock/recover?session_id=`: re-shows the key for a known session; the
  page also says "lost it? reply to your Stripe receipt" (Pranav looks it up
  in the subscription metadata). No email sending in this version.
- Cancelling: Stripe's customer portal link is enabled in the receipt emails
  (Stripe dashboard setting); the app has no manage page.

**Environment.** Local: `GIGOS_KEY`, `GIGOS_FEED_URL` (optional override).
Feed: `GIGOS_ROLE=feed`, `FEED_DATABASE_URL`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `NEXT_PUBLIC_SITE_URL`, plus the
existing `BASIC_AUTH_*` left empty (the feed is public). `.env.example`
documents both groups.

### Privacy, in the words the docs use

Free: GigOS reads Freelancer.com's public API from your machine; nothing is
sent anywhere. Pro: your fetch sends your key and your lane's search words to
the GigOS feed, which fetches Freelancer for you and counts the calls; your
weights, floors, never-want words, résumé and proposals never leave your
machine. The feed keeps a count per key per day and nothing else.

### Failure modes that must stay graceful

- Feed down or unreachable → free fetch for the first lane plus one line.
- Key lapsed (`past_due`/`canceled`) → same, with the status in the line.
- Fair-use cap → `429` → the remaining lanes of that fetch are skipped with a line.
- Webhook late → the success page issues the key itself; the webhook finds it.
- Stripe or Postgres misconfigured on the feed → `/unlock` shows a plain
  "checkout is not available right now" and the feed API answers `503`.
- A free user with an old multi-lane profile → first lane fetched, others
  listed as waiting, nothing deleted.

## What's left to the builder

- Whether `proxy.ts` can read the profile file on Next 16's default runtime
  (the bundled docs decide); if not, a tiny `GET /api/setup/state` and a
  cookie set by the Setup save carry the "has a lane" bit.
- The exact Freelancer `limit` ceiling for `/projects/active/` and paging if
  it is under 50.
- Postgres provider (Neon or Supabase via the marketplace skill) and whether
  the keys schema uses drizzle migrations or one SQL file.
- Key generation (crypto random, base62) and the idempotency key for issuing.
- Unlock page styling (light/gold tokens, no app shell).
- Test strategy for the feed: route handlers unit-tested with an in-memory
  keys store behind an interface; Stripe calls behind a thin client that the
  tests replace; one real Checkout run in Stripe test mode at the gate.

## Done means

- Fresh clone, `npm run setup` → lane → 10 gigs; `npm run dev` with no lane
  opens on `/setup?first=1`; saving lands on Discover with gigs.
- Free user: a second lane is refused in both doors with the gate line; the
  fetch keeps 10 per lane and never calls the feed (a test asserts no request
  to `GIGOS_FEED_URL`).
- Pro user (test key against a local feed role on another port): up to 50 per
  lane across two lanes; a revoked key falls back to free with the line.
- Feed role: `GET /api/feed/projects` meters and caps; `401/402/429/503` as
  specified; the webhook issues and revokes keys idempotently; `/unlock` shows
  the Stripe price; one real Stripe test-mode checkout ends on a success page
  with a key that the local app then accepts.
- Demo unchanged except the gate line and a disabled key field; `/setup`
  still read-only.
- README, skill and launch kit carry the Pro paragraph and the privacy
  sentence; no price, plan name or domain hardcoded outside one constants
  file and the env.
- `tsc` 0, vitest green including tests for the plan rules, the quota and
  lane enforcement in both doors, the feed handlers, the webhook state
  machine, and the first-run redirect.
