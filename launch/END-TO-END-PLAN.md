# GigOS: end-to-end plan from here to launched, then to Pro live

_Written 23 Dec 2026, branch `launch/linkedin-prep` at `5e8af0e`. Code state: tsc 0,
vitest 41 files / 257 tests, Phase 1 (first run + plan rules, switch off) and Phase 2's
code (license service, Stripe flow, legal drafts) reviewed and pushed. `main` is 40
commits behind._

Each step names who does it, the command or click, and what "done" looks like. Steps
inside a stage run in order; stages A, B and C run in order; stage D starts whenever
you want and does not block the launch.

Legend: **[you]** only you can do it · **[me]** say the word and I do it ·
**[together]** you drive, I check.

---

## Stage A: make the install command true (one sitting, ~20 min)

The posts tell people to run

```bash
curl -fsSL https://raw.githubusercontent.com/handelosio-maker/gigos/main/scripts/install.sh | bash
```

Today that URL points at a private repo whose `main` lacks everything since 21 Dec.

- [x] **A1 [me] Merge `launch/linkedin-prep` into `main`, push.** Fast-forward, no
      conflicts expected (main has had no other commits). Done: `git log main -1`
      shows `5e8af0e`.
- [x] **A2 [you] Flip the repo to public.** (done 23 Dec, after the transfer) (23 Dec: the repo was transferred to `handelosio-maker`; accept the transfer, then this step happens at https://github.com/handelosio-maker/gigos/settings.) GitHub → Settings → Danger zone → Change
      visibility. Before you click: the repo has no `.env*` file tracked (checked:
      only `.env.example`), no real profile, no databases. Done: the curl above
      returns the script.
- [x] **A3 [together] Dry-run the install on a throwaway HOME** (done 23 Dec twice: from the local clone, then with the real public URL after A2: fresh HOME, clone from github.com/handelosio-maker/gigos, install, db created, no profile, skill linked, first open → `/setup?first=1`, service pages 404) so the first stranger
      does not find the bug:
      ```bash
      HOME=$(mktemp -d) bash -c 'curl -fsSL https://raw.githubusercontent.com/handelosio-maker/gigos/main/scripts/install.sh | bash'
      ```
      Done: it ends with the "run `npm run setup`" line, no profile copied, no error.

## Stage B: your machine, your profile (one evening)

- [x] **B1 [you] Sign in to the Claude CLI again.** (done 23 Dec) Run `claude` in a terminal; the
      login expired. Done: `claude -p "say ok"` prints ok.
- [ ] **B2 [you] Run the first-run flow on your real install.** In your GigOS folder:
      ```bash
      npm run setup
      ```
      Lane → the market's top earners → pick 3 trends → fit → rates → save → "Fetch your
      first 10 gigs now?" yes. Done: `gigos.profile.json` is v2 with your lane, and
      Discover shows your gigs on :3313. (Your database is untouched by this; the fetch
      only adds gigs.)
- [ ] **B3 [you] Set `profilePath`** in `gigos.profile.json` to your résumé HTML so the
      live proposal step reads your background. Done: one proposal generated on :3313
      names you, not a placeholder.
- [ ] **B4 [you] Install Ollama and pull one model** for Post 3's comparison:
      ```bash
      brew install ollama && ollama serve &
      ```
      ```bash
      ollama pull llama3.1
      ```
      Done: `curl -s localhost:11434/api/tags` lists the model.
- [ ] **B5 [together] Time the two brains on the same gig.** Same gig id, same proposal
      step, once with `GIGOS_LLM=claude`, once with `GIGOS_LLM=ollama GIGOS_LLM_MODEL=llama3.1`:
      ```bash
      time curl -s -X POST localhost:3313/api/pitch/generate -H 'content-type: application/json' -d '{"gigId":"<id>"}'
      ```
      Write down minutes and the grade each returned. These are Post 3's `<X>`, `<A>`,
      `<Y>`, `<B>`. Done: two numbers each, from a real run, not an estimate.

## Stage C: the posts and the video (half a day)

- [ ] **C1 [you, me to apply] Fill the brackets in `launch/LINKEDIN-POSTS.md`.** Six
      open slots: Post 1 `<N> months`; Post 2 `<N> weekends` (and "131 tests" is now
      257); Post 3 `<X>/<A>/<Y>/<B>` from B5 and the `<Ollama model>` name. Send me the
      numbers and I replace them. Done: `grep '<' launch/LINKEDIN-POSTS.md` shows only
      the checklist line.
- [x] **C2 [me] Fix Post 2's stale line.** "Mine has 20 keywords and a $1,500 floor"
      predates lanes. Replacement: "Mine has one lane, three trends and a floor; yours
      will be different, and nothing else changes." Done when you have read it.
- [ ] **C3 [me] Re-run the post audit** (`linkedin-humanizer --mode audit`) on the three
      filled posts: no question as the first line, number-first where possible, one
      contrast and one triple each, no em-dash overrun. Done: three passes.
- [ ] **C4 [you] Record the video** from `launch/DEMO-VIDEO-SCRIPT.md` (0:00 cold open,
      0:35 your lane, 1:00 find, 1:20 proposal, 1:45 track, 2:05 the real thing, 2:45
      close). Start the demo first with `npm run demo` (:3314). Rules: never show :3313,
      never show your profile file, Studio in demo mode needs no Claude login but the
      "real thing" segment does (B1). Done: one take under 3:10 you would send to a
      client.
- [ ] **C5 [you] Post.** Tue/Wed/Thu, 07:30 to 09:00 your time. Post 1 with the video,
      the install command in the first comment, not the body. Post 2 two days later,
      Post 3 the week after, once DMs from Post 1 have told you which pain they repeat.
      Done: Post 1 is up and the first comment holds the install line.
- [ ] **C6 [you] DM routine.** The CTA is a DM, so for the first three days answer each
      within the hour, and keep a note of every question twice asked: that list is
      Post 3's edit and the next feature.

## Stage D: GigOS Pro live (after the launch; nothing here blocks posting)

Plan Task 13 in `docs/superpowers/plans/2026-12-22-gigos-first-run-pro.md`; ledger in
`.superpowers/sdd/2026-12-22-gigos-first-run-pro/progress.md`. The free skill ships
with the gate off; one constant flips it.

**D1 [you] Accounts and values** (Task 7). Collect these into a note; they become the
service's Vercel env group:

| Item | Where | Becomes |
|---|---|---|
| A domain for the service | your registrar, or Vercel domains | `UNLOCK_URL`, `SERVICE_URL`, `NEXT_PUBLIC_SITE_URL` |
| Stripe account, Stripe Tax on | dashboard.stripe.com → Tax | tax collected per buyer's country |
| Product "GigOS Pro", one recurring price, test mode first | Stripe → Products | `STRIPE_PRICE_ID` |
| Restricted key: Checkout Sessions write, Subscriptions write, Prices/Products/Customers read | Stripe → Developers → API keys | `STRIPE_SECRET_KEY` |
| Webhook endpoint, pinned API version, five events listed in `.env.example` | Stripe → Developers → Webhooks (after D4) | `STRIPE_WEBHOOK_SECRET` |
| Terms URL `<domain>/legal/terms` and privacy URL | Stripe → Settings → Public details | checkout refuses to open without it |
| Customer portal on, link in receipt emails | Stripe → Settings → Billing → Customer portal | how a subscriber cancels; the app has no manage page |
| Postgres | `vercel:marketplace` skill, discover, pick Neon or Supabase | `SERVICE_DATABASE_URL` |
| Operator name, address, email, phone, VAT id | you | `LEGAL_OPERATOR_*` on the legal pages |
| Key-record deletion grace in days | your call; 90 is the default | `SERVICE_PURGE_DAYS` and the privacy page's number |
| A lawyer's pass over the three legal drafts | `lib/service/legal-text.ts`; the nine flags are in the ledger under Task 12 | wording changes, applied by me |
| Re-read of Freelancer's API terms | https://www.freelancer.com/about/apiterms | confirms "charge for your Application" still holds and no proxy was added |

- [ ] **D2 [me] Local end-to-end in Stripe test mode** with D1's test values in
      `.env.local`: service on :3316, `stripe listen --forward-to localhost:3316/api/stripe/webhook`,
      subscribe at `/unlock` with Stripe's test card, land on `/unlock/success` with a
      `gk_` key; then on a throwaway app profile: `npm run setup -- --key <key>` says
      Pro active, a second lane is accepted, the fetch keeps up to 50 per lane; cancel
      in the test dashboard, the key is refused with "subscription canceled". Also the
      replay cases the reviewers asked for: `subscription.updated` after `deleted` stays
      canceled; a failed payment on the current API version turns past_due; a 100%
      promotion code; the Postgres store exercised for issue, read, status, purge.
- [ ] **D3 [me] Migrate the database and schedule the purge.** `npm run service:migrate`
      against `SERVICE_DATABASE_URL`; `npm run service:purge` on a daily Vercel Schedule.
- [ ] **D4 [me] Deploy a preview** with `vercel` and the service env (`GIGOS_ROLE=service`).
      Check `/unlock` shows the price, `/api/license/key` answers 401 to a made-up key,
      the legal pages show your operator details. Point the Stripe webhook at the
      preview and run one more test checkout against it.
- [ ] **D5 [me, with your written OK] Production.** `ALLOW_PROD=1 vercel --prod`, switch
      the Vercel env to live-mode Stripe keys, move the webhook to the production URL.
- [ ] **D6 [me] Flip the switch and ship the docs.** `UNLOCK_URL` and `SERVICE_URL` in
      `lib/pro.ts` set to the domain; README "GigOS Pro" paragraph; skill file "Pro key"
      row and the rule that the skill never buys or enters a key for the user; Post 2's
      "coming" line becomes the Pro paragraph in a comment; checklist and EVOLUTION.
      Gate: tsc 0, vitest green, demo `/setup` read-only with a disabled key field,
      `/triage` shows the gate line once, your own key makes your install Pro. Commit,
      push, merge to `main`.
- [ ] **D7 [you] Buy one subscription yourself in live mode** and refund it: the only
      proof the live keys, tax and receipt email work end to end.

## Stage E: after

- Watch the service's Vercel logs for `[gigos service]` lines the first week; a
  webhook 500 means Stripe is retrying something I should see.
- German portal copy needs a native read before any German-speaking push.
- The won-to-paid watchdog (EVOLUTION #10) fires only on the demo's case; a feature
  for the first paying users' feedback, not before.

## Order of operations, at a glance

```
A1 merge → A2 public → A3 dry-run install
B1 claude login → B2 npm run setup → B3 profilePath → B4 ollama → B5 timings
C1 brackets → C2 stale line → C3 audit → C4 record → C5 post → C6 DMs
D1 accounts (any time) → D2 local e2e → D3 db → D4 preview → D5 prod → D6 switch + docs → D7 real purchase
```

Critical path to the first post: A1 → A2 → B1 → B2 → B5 → C1 → C4 → C5. Everything
in D is parallel to it.
