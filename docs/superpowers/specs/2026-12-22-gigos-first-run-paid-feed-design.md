# GigOS first run and GigOS Pro: lane first, 10 gigs free, a key for more

Date: 2026-12-22 · Status: draft for Pranav's approval · Branch: `launch/linkedin-prep` · Builds on `2026-12-21-gigos-setup-market-design.md` (shipped the same day).

## Intent and the why

A new user's first moment with GigOS should be "what's your lane?", and the
answer should fill the whole app for that lane before they do anything else.
That is the preview: real top earners, real briefs, their own Discover.

GigOS stays what the launch says it is: a free, local skill with no account
and no server in the gig path. What is sold is the application's higher
limits: ten live gigs per lane per fetch and one lane are free; a paid key,
"GigOS Pro", unlocks more lanes and up to 50 gigs a lane. The gigs always
come straight from Freelancer.com to the user's own machine. Pranav's only
server answers one question, "is this key active?", and sells the key.

The paid tier is not part of the LinkedIn launch. It ships behind a switch
that is off until the service, Stripe and the legal pages exist; the launch
stays exactly as true as the posts say.

## Goals

1. **First run** (both doors): with no lane saved, the app opens on Setup
   step 1 until one is; saving fetches the first 10 gigs and lands on
   Discover. The terminal flow already asks lane first; it gains "fetch now".
2. **A plan the app knows**: free = 1 lane, 10 gigs per lane per fetch; Pro =
   unlimited lanes, up to 50 gigs per lane per fetch. Both read Freelancer
   from the user's machine. Both doors show the same one line where the
   limit bites, linking to the checkout, once the tier is live.
3. **One switch**: while `UNLOCK_URL` is empty the app behaves as it does
   today (any number of lanes, 10 per lane, no gate line, no Key step).
   Setting it turns the Pro tier on everywhere at once.
4. **A key slot** in Setup and `npm run setup -- --key`, stored in
   `.env.local`, checked against the license service with a local cache so a
   fetch never waits on the network, with a plain message when the key is
   missing, invalid or lapsed (the fetch then runs as free).
5. **The license service**: this codebase deployed once more on Vercel with
   `GIGOS_ROLE=service`: a keys table in Postgres, Stripe Checkout
   (subscription, Stripe Tax, VAT-ID collection, business customers only), a
   webhook that issues and revokes keys, a success page that shows the key
   once, a key-check endpoint, and the three legal pages a Berlin merchant
   needs for B2B sales (Impressum, privacy, terms).
6. **Honest copy**: Post 2 gets one line now ("a paid tier for more lanes is
   coming; the free skill stays free and local"); README, skill and posts get
   the Pro paragraph and the privacy sentence when the switch flips.

## Non-goals

- Accounts, passwords or sessions in the local app. The key is the only
  credential and it lives on the user's machine.
- A GigOS server in the gig path. No proxy, no metering of gig calls, no
  server-side scoring. Weights, floors, off-lane words, résumé and briefs
  never leave the machine, on either tier.
- New gig sources. Pro is more of the same board; Upwork, Contra and Malt
  have no public API.
- Consumer sales. Terms say business use only; the German consumer
  cancellation button and withdrawal notice are therefore out of scope.
- Team plans, seats, usage dashboards, refunds UI, a manage page. Stripe's
  hosted receipt and portal link do what they do.

## Anti-goals

- A free user's machine contacting Pranav's server for any reason.
- The gate shipping before there is something to buy: the 1-lane limit, the
  402, the terminal refusal and the gate line must all be dead until the
  switch is set, so launch-day users keep the multi-lane feature the README
  advertises.
- Re-serving Freelancer results from a GigOS server. Their API terms allow
  charging for an application and forbid redistributing or syndicating API
  access; the design must stay on the allowed side.
- The gate getting in the way of the free product: no modal, no countdown, no
  nag on every page. One line where the limit is; the terminal prints it once.
- Hardcoding a price, a plan name in six places, or a domain in code. One
  constants file and the env.

## Constraints (verified on 2026-12-22)

- Freelancer.com API Terms & Conditions (https://www.freelancer.com/about/apiterms):
  a developer "may charge for your Application" but may not "sell, rent,
  lease, sublicense, redistribute, or syndicate access to the API", may not
  use it to replicate or compete with Freelancer, and may not circumvent rate
  limits. The page is old and may have changed; Pranav re-reads it before the
  switch flips. The free product already reads the public endpoint
  anonymously from each user's machine; this design adds no server call to
  Freelancer.
- Nothing of Pranav's is deployed today (`HANDOFF.md`: no Turso, no prod
  deploy; the launch checklist chose video + DM, no deploy). The service needs
  a domain, a Stripe account with Stripe Tax activated, a webhook endpoint
  and a Postgres database before the checkout link resolves.
- Next.js 16.2 app router; `proxy.ts` is the request hook and runs on the
  Node runtime by default (bundled docs, `proxy.md`), so it may read the
  profile file. It already gates the hosted build with Basic auth.
- Hosted-variant precedent: eight routes answer 501 under `SYNC_DISABLED=1`.
  A role flag is the same pattern.
- The root layout reads SQLite (`getNavCounts`) and the profile on every
  request; the service deployment has neither.
- `lib/live-gigs.ts` fetches `…/projects/active/?query=…&limit=20` per lane
  query and keeps `perLane` (10). The endpoint's `limit` ceiling for 50 is
  re-verified in the plan's first task (page with `offset` if lower).
- `.env*` is gitignored; `.env.example` is committed. `npm run setup` and
  `POST /api/setup/profile` write the profile and apply the database; the
  route sits behind a same-origin guard.
- No Stripe or Postgres client in `package.json`; `drizzle-orm` is present and
  speaks Postgres.
- Pranav sells from Berlin: EU VAT; B2B reverse charge needs the buyer's VAT ID.

## Approaches considered

**Where the paid tier is enforced**

1. **A metered GigOS feed** that proxies Freelancer for paying users
   (the first draft). Enforceable, but it re-serves API results by
   subscription, which Freelancer's terms forbid. Rejected after the builder
   check surfaced the terms.
2. **A license check only** (chosen): the key unlocks the application's
   limits; the user's own machine fetches Freelancer at both tiers; the
   server answers "is this key active" and sells keys. Allowed by the terms
   ("charge for your Application"); limits are a convention in public code,
   which Pranav accepts: Pro sells the product and its upkeep, not access.
3. Pause the paid tier and ship first run + free quota only. Kept as the
   fallback if Stripe or the legal pages slip; Phase 1 below is exactly this.

**Where the service lives**

- **One app, two roles** (chosen): service routes and pages in this repo,
  on with `GIGOS_ROLE=service`, deployed once from `main`. Shares the
  constants and the plan rules; one test suite; one deploy.
- A `service/` app inside the repo: isolated, cannot import `lib/`.
- A separate private repo: a second pipeline for a solo launch.

## Decisions confirmed by Pranav (2026-12-22)

- GigOS stays a local skill; "sign up" is the first-run lane pick, not an account.
- Free: 1 lane, 10 gigs per lane per fetch. Pro: unlimited lanes, up to 50 per lane.
- The key unlocks the application; no proxy; limits are honor-system in public code.
- The key is a Stripe subscription; Pranav is the merchant; Stripe Tax for VAT.
- First open with no lane → Setup step 1; saving fetches and lands on Discover.
- One app, two roles.
- Launch free; the gate switches on later with one constant. Post 2 gets one honest line.
- Buyers are freelancers as businesses, B2B only; legal pages are part of the build.

## The design

### Vocabulary

- **Plan**: `free` or `pro`. `lib/plan.ts` exports
  `FREE = { tier: "free", maxLanes: 1, perLane: 10 }`,
  `PRO = { tier: "pro", maxLanes: null, perLane: 50 }`, and
  `LAUNCH = { tier: "pro", maxLanes: null, perLane: 10 }`: while the switch is
  off everyone is on `LAUNCH`, which is today's behaviour exactly (every
  lane, 10 per lane, no gate because the tier is "pro"); once it is on, the
  plan is Pro when the local license cache says the key is good and Free when
  there is no key or the cache says it is not. (Amended while planning: the
  first draft said "Pro while off", which would have raised the launch's
  10-per-lane fetch to 50.)
- **The switch**: `lib/pro.ts` holds `UNLOCK_URL` (empty string until the
  service is live), `PLAN_NAME = "GigOS Pro"`, and `SERVICE_URL`. Everything
  about the tier reads these three; `GIGOS_SERVICE_URL` in the env overrides
  the last one for tests against a local service.
- **Key**: `gk_` + 32 random base62 characters, issued by the service, stored
  on the user's machine as `GIGOS_KEY` in `.env.local` (never in the profile,
  which people may share).
- **License cache**: `gigos.license.json` next to the database (gitignored):
  `{ key, status, renewsAt, checkedAt }`. A check is fresh for 24 hours; a key
  that was good within the last 7 days still counts while the service is
  unreachable; after that the plan is Free with the reason shown.
- **The gate line** (exact copy, both doors):
  `10 gigs per lane are free. Unlock more lanes and up to 50 a lane with a GigOS key.`
  followed by `UNLOCK_URL` as a link in the app and as text in the terminal.

### Local side

**First run.** `proxy.ts` gains a second job when the role is not `service`:
for a page request (not `/api/*`, `/_next/*`, static files, `/setup`), if the
profile has no lanes, redirect to `/setup?first=1`. The profile is read with
`readProfileSafe()`, cached per file mtime (one `stat` per page request). The
demo never redirects (its profile has a lane). `/setup?first=1` shows a
welcome header ("Welcome to GigOS. Pick your lane; everything else follows.")
and, after a successful save, calls `POST /api/setup/fetch` and goes to
Discover, so the first screen is the lane working. The terminal keeps asking
lane first; after saving it asks `Fetch your first 10 gigs now? (Y/n)`;
`--fetch` does it without asking (the skill passes it), creating and
migrating `gigos.db` first when it does not exist.

**Quota.** `fetchLiveGigs` takes `plan`: the Freelancer call asks for
`limit = max(20, plan.perLane)` per query and keeps `plan.perLane` per lane;
lanes beyond `plan.maxLanes` are skipped and reported ("<label> and <n> more
lanes wait for a key"). The result gains `plan` and `notice` so both doors
show the same words. No call anywhere but Freelancer.

**Lanes.** Only when the switch is on and the plan is Free: the terminal's
`--add` (and the interactive "Add another lane?") prints the gate line and
exits 1; `POST /api/setup/profile` answers `402 { ok: false, error: <gate
line>, unlock: UNLOCK_URL }` when the save grows the lane count past the plan
(an old multi-lane profile can still save weights, cut-offs and rates); Setup
step 1 greys "Add a lane instead" and shows the line; the Market card lists
extra lanes as "waiting for a key". Nothing is deleted.

**Key slot.** When the switch is on, Setup gets a fifth step, `5 Key`
(`?step=key`): one field `input[name=gigos-key]`, a "Check" button that calls
`GET /api/setup/key` (which asks the service's `/api/license/key`, writes the
license cache, and returns `{ ok, status, renewsAt }`), and Save, which
`POST /api/setup/key` writes as `GIGOS_KEY=…` into `.env.local`
(`lib/env-file.ts`: upsert one line, create the file if missing) and sets
`process.env.GIGOS_KEY` in the running server. The terminal:
`npm run setup -- --key gk_…` does the same and prints the check result; if
the service is unreachable it stores the key anyway and says so; `--key ""`
removes it. The step shows the plan in force ("Free: 1 lane, 10 gigs per lane"
/ "Pro until <date>") and the gate line when free. In the demo the field is
disabled with the usual notice. The `tsx` scripts load `.env.local`
themselves so the terminal door sees the key.

**Where the gate line shows** (switch on, plan Free): Discover, under the gig
list (`<p data-gate>`); the Market card, trailing the lane line ("· free: 10
per lane"); Setup steps 1 and 5; the terminal once after the per-lane summary.
Nowhere else.

### Service side (`GIGOS_ROLE=service`)

**Role switch.** `lib/role.ts`: `isService()`. When true: the root layout
renders a bare document from a module that imports neither `lib/db` nor the
profile (the libsql client must never open a `file:` URL on Vercel);
`proxy.ts` sends every path that is not `/unlock*`, `/legal/*`,
`/api/license/*`, `/api/stripe/*` or a static asset to `/unlock`. When false
(every local install) the service routes and pages answer 404.

**Keys.** Postgres from the Vercel Marketplace (provider picked with the
marketplace skill at build time) through `SERVICE_DATABASE_URL` with
`drizzle-orm/postgres-js`; schema in `lib/service/schema.ts`, migrations in
`drizzle-service/`, applied by `npm run service:migrate`. One table:
`license_keys (key pk, email, company, vat_id, stripe_customer_id,
stripe_subscription_id unique, status in active|past_due|canceled,
renews_at, created_at, updated_at)`. Keys are stored in clear: they are
low-value credentials and the success and recover pages must show them.
Stripe's statuses map as `trialing`/`active` → `active`; `past_due`,
`unpaid`, `incomplete` → `past_due`; `canceled`, `incomplete_expired` →
`canceled`.

**License API.** `GET /api/license/key` · `Authorization: Bearer <key>` →
`200 { ok: true, status, renewsAt }`, `401` unknown key. `Cache-Control:
no-store`, no CORS headers (called from Node). Nothing else is served to the
app; no gig data crosses this server.

**Stripe.**
- `/unlock` (page, no app shell): "GigOS Pro", the price read from the Stripe
  Price object (`STRIPE_PRICE_ID`), three lines of what it buys, "business use
  only", a "Subscribe" button that POSTs to `/api/stripe/checkout`, and links
  to the three legal pages.
- `POST /api/stripe/checkout`: Checkout Session with `mode: "subscription"`,
  `automatic_tax: { enabled: true }`, `tax_id_collection: { enabled: true }`,
  billing address required, `customer_creation: "always"`, `success_url:
  /unlock/success?session_id={CHECKOUT_SESSION_ID}`, `cancel_url: /unlock`.
- `POST /api/stripe/webhook`: verifies the signature; `checkout.session.completed`
  → issue the key (idempotent on `stripe_subscription_id`) and write it into
  the subscription's metadata so Pranav can find it in the dashboard;
  `customer.subscription.updated` → mirror status and `renews_at`;
  `customer.subscription.deleted` → `canceled`; `invoice.payment_failed` →
  `past_due`.
- `/unlock/success?session_id=`: retrieves the session server-side, issues
  the key if the webhook has not yet (same idempotent path), shows it once
  with both ways to use it (`npm run setup -- --key gk_…`, Setup → Key).
- `/unlock/recover?session_id=`: re-shows the key for a known session and
  says "lost it? reply to your Stripe receipt" (Pranav looks it up in the
  subscription metadata). No email sending in this version.
- Cancelling: Stripe's customer portal link is enabled in receipt emails
  (dashboard setting).

**Legal pages** (`/legal/impressum`, `/legal/privacy`, `/legal/terms`): static
pages with Pranav's details from the env (`LEGAL_OPERATOR_*`), drafted for his
review by the legal-compliance agent in his setup; the terms state business
use only, what the key buys, the subscription term and cancellation via
Stripe, and the privacy page says what the service stores (below). Not legal
advice; Pranav signs off before the first sale.

**Environment.** Local: `GIGOS_KEY`, `GIGOS_SERVICE_URL` (override). Service:
`GIGOS_ROLE=service`, `SERVICE_DATABASE_URL`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `NEXT_PUBLIC_SITE_URL`,
`LEGAL_OPERATOR_*`; `BASIC_AUTH_*` left empty (the pages are public).
`.env.example` documents both groups.

### Privacy, in the words the docs use

Free and Pro alike: GigOS reads Freelancer.com's public API from your
machine; your weights, floors, never-want words, résumé, briefs and proposals
never leave it. Pro adds one thing: once a day your machine asks the GigOS
service whether your key is active, sending the key and nothing else. The
service keeps your key, the business details and Stripe customer and
subscription ids from your purchase, and nothing about the gigs you fetch.

### Failure modes that must stay graceful

- Service unreachable → the last good check holds for 7 days, then Free with
  "couldn't reach the GigOS service since <date>".
- Key lapsed (`past_due`/`canceled`) → Free with the status in the line.
- Webhook late → the success page issues the key itself; the webhook finds it.
- Stripe or Postgres misconfigured → `/unlock` shows "checkout is not available
  right now"; `/api/license/key` answers `503` and the app treats it as unreachable.
- Switch off (today) → no limits, no line, no Key step; nothing to break.
- A free user with an old multi-lane profile, switch on → first lane fetched,
  the others listed as waiting, nothing deleted.

### Phases

- **Phase 1, ships with the launch:** first run in both doors (redirect,
  welcome header, fetch after save, `--fetch`), `lib/plan.ts` and `lib/pro.ts`
  with the switch off, the quota and lane rules and the key slot implemented
  and tested behind the switch, Post 2's one line.
- **Phase 2, after the launch:** the service role, keys table, license API,
  Stripe checkout, webhook, success and recover pages, legal pages, the
  `.env.example` groups, one real test-mode checkout, then the switch flipped
  and the Pro paragraph in README, skill and posts.

## What's left to the builder

- The exact Freelancer `limit` ceiling for `/projects/active/` and paging if
  it is under 50.
- Postgres provider (via the marketplace skill) and whether the keys schema
  uses drizzle migrations or one SQL file.
- Key generation (crypto random, base62) and the idempotency key for issuing.
- Unlock and legal page styling (light/gold tokens, no app shell).
- Test strategy for the service: route handlers unit-tested with an
  in-memory keys store behind an interface; Stripe behind a thin client the
  tests replace; one real Checkout run in Stripe test mode at the gate.
- How the license cache is invalidated when `--key ""` removes the key.

## Done means

- Fresh clone: `npm run setup` → lane → "fetch now" → 10 gigs; `npm run dev`
  with no lane opens on `/setup?first=1`; saving lands on Discover with gigs.
- Switch off: every existing behaviour unchanged (multi-lane profiles fetch
  every lane; no gate line anywhere; no Key step); a test asserts no request
  leaves for any host but Freelancer.
- Switch on, Free: a second lane is refused in both doors with the gate line;
  the fetch keeps 10 for the first lane and reports the waiting lanes.
- Switch on, Pro (test key against a local service role on another port):
  up to 50 per lane across two lanes; a revoked key, after the cache expires,
  falls back to Free with the line; an unreachable service within 7 days of a
  good check still counts as Pro.
- Service role: `/api/license/key` 200/401/503 as specified; the webhook
  issues and revokes keys idempotently; `/unlock` shows the Stripe price and
  the legal links; one real Stripe test-mode checkout with a VAT ID ends on a
  success page with a key the local app then accepts.
- Demo unchanged except, once the switch is on, the gate line and a disabled
  key field; `/setup` still read-only.
- No price, plan name, domain or operator details hardcoded outside
  `lib/pro.ts` and the env; Post 2 carries its one honest line.
- `tsc` 0, vitest green including tests for the plan rules with the switch
  on and off, the quota and lane enforcement in both doors, the license cache
  and its grace period, the service handlers, the webhook state machine, and
  the first-run redirect.
