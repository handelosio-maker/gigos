/**
 * Bring the real data up to date — Gmail sweep 2026-09-25.
 *
 * Unlike `fill-real.ts` (a one-shot that wipes and re-seeds), this is
 * SURGICAL and IDEMPOTENT: it removes dead leads, closes what aged out,
 * and adds what the sweep actually found, while preserving real history
 * (closed gigs, graded proposals, live engagements).
 *
 * Facts only. Unknown budgets/values stay null; nothing is estimated.
 * Run: npx tsx scripts/refresh-real.ts
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { CLOSED_STATUSES } from "../lib/constants";
import * as schema from "../lib/db/schema";
import { activities, gigs, scoutGigs, syncState } from "../lib/db/schema";

const url =
  process.env.TURSO_DATABASE_URL ??
  process.env.DATABASE_URL ??
  `file:${path.join(process.cwd(), "gigos.db")}`;

type Db = LibSQLDatabase<typeof schema>;
/** The handle Drizzle hands the transaction callback — narrower than `Db`. */
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
const d = (iso: string) => new Date(iso);

const SWEPT_AT = d("2026-09-25T14:40:00Z");
const FL = "https://www.freelancer.com";

/* ── 1. Dead leads to drop ─────────────────────────────────────────────────
   The 2026-07-16 digest is ten weeks old. Freelancer postings roll over long
   before that, and none of these were ever triaged. Dropped by URL so a
   re-run is a no-op.
   NOTE: liveness could NOT be probed — freelancer.com serves a login wall to
   unauthenticated fetches, so posting-check returns `unknown`, not `expired`.
   These go on age + never-actioned, not on a verified 404.                  */

const DEAD_SCOUT_URLS = [
  `${FL}/projects/web-development/Code-Generation-Website.html`,
  `${FL}/projects/laravel/Job-Listing-Website-classified.html`,
  `${FL}/projects/cms/Cybersecurity-Service-Website.html`,
  `${FL}/projects/web-development/Links-need-completing.html`,
  // Promoted 2026-09-25 off a ten-week-old brief, €14–113 band, no proposal
  // and no notes — stale triage noise rather than a real pipeline card.
  `${FL}/projects/web-development/Modern-Lead-Gen-Website-Build.html`,
];

const DEAD_GIG_TITLES = ["Modern Lead-Gen Website Build"];

/* ── 2. Aged out, but the work product is real ─────────────────────────────
   MedicoLegal carries a genuine graded proposal (77) that was never sent.
   Closing it keeps the funnel honest without throwing away the artifact.   */

const AGED_OUT = {
  gigTitle: "MedicoLegal Case Management App",
  status: "withdrawn",
  closedReason: "timing",
  activityTitle: "Closed unbid — posting aged out",
  activityBody:
    "Pipeline review 2026-09-25: brief first seen 2026-07-16, proposal drafted and graded 83/100 → 77/100 on 2026-08-18 but never submitted. Ten weeks on, the posting is past any realistic bid window. Proposal and grade kept as work product.",
};

/* ── 3. Live but stalled ───────────────────────────────────────────────── */

const STALLED = {
  gigTitle: "Brand kit: symbol + wordmark logo system",
  nextAction:
    "Chase Pushkar for the symbol + finish + ground pick — stalled 10 weeks",
  nextActionDue: d("2026-09-29T09:00:00Z"),
  activityTitle: "Stalled 10 weeks — no client reply since 2026-07-16",
  activityBody:
    "Pipeline review 2026-09-25: Gmail sweep found no message from Pushkar since the routes board was shared on 2026-07-16. Still awaiting his symbol/finish/ground pick (he wants bright metallic gold). Commercial terms still unrecorded.",
};

/* ── 4. New since the last sweep ───────────────────────────────────────────
   Evidence: Gmail thread 1a09b18d5deb82e6 + the Lexware payroll invite.
   Payroll-based engagement with a Berlin staffing UG, so it is booked as a
   `contract`, not a marketplace gig. `platform` is the one inferred field —
   how the relationship started is not in email.                            */

const WAYUP = {
  client: "WAYUP COLLECTIVE (Vero Qabrati)",
  gigTitle: "Staffing engagement — wayupcollective UG",
  platform: "referral",
  budgetFit: "unknown",
  location: "Berlin",
  engagement: "contract",
  scope: "medium",
  status: "won",
  wonAt: d("2026-09-14T18:07:45Z"),
  lastActivityAt: d("2026-09-14T18:07:45Z"),
  nextAction: "Chase Vero for the contract — promised 2026-09-14, 11 days open",
  nextActionDue: d("2026-09-26T09:00:00Z"),
  notes:
    "Onboarded to wayupcollective UG (haftungsbeschränkt), Berlin — Geschäftsführerin Veronika Qabrati, HRB 161598 B, USt-IdNr. DE363150435. Docs submitted 2026-09-13 (passport, German Tax ID, Anmeldung, insurance certificate, RP card, IBAN). Lexware payroll self-service account activated 2026-09-14. Vero: \"Contract will be sent in the following days. Welcome to the team!\" — as of 2026-09-25 no contract and no payroll notification has arrived. Rate and hours not stated in any email, so budget/value stay null.",
  timeline: [
    {
      type: "email_out",
      title: "Contract documents + IBAN sent to Vero Qabrati",
      body: "Passport, German Tax ID, Anmeldung, insurance certificate and RP card attached; IBAN supplied.",
      at: d("2026-09-13T14:24:32Z"),
      source: "gmail",
    },
    {
      type: "email_in",
      title: "Lexware payroll self-service invite (wayupcollective UG)",
      body: "Veronika Qabrati runs payroll via Lexware and invited the account — activation link issued.",
      at: d("2026-09-14T18:05:10Z"),
      source: "gmail",
    },
    {
      type: "email_in",
      title: "Vero: account activated, contract to follow — \"Welcome to the team!\"",
      body: "Confirmed onboarding; said the contract would be sent in the following days and that payroll notifications would follow.",
      at: d("2026-09-14T18:07:45Z"),
      source: "gmail",
    },
  ],
};

/* ── 5. Fresh Discover feed — Freelancer digests 2026-09-24 / 2026-09-25 ───
   On-lane only. The sales/commission, data-entry and sub-€30 micro-tasks in
   both digests are left out rather than padded in. Only one of the ~43
   briefs swept clears the rate bar — that is the real finding.             */

const D24 = d("2026-09-24T02:55:11Z");
const D25 = d("2026-09-25T03:00:43Z");

const NEW_SCOUT_GIGS = [
  {
    platform: "freelancer",
    title: "Responsive Node.js HTML5 Corporate Website",
    client: "Freelancer brief",
    url: `${FL}/projects/nodejs/Responsive-Node-HTML-latest-technologies.html`,
    reason:
      "Digest 2026-09-25 · €2,638–4,397 and Next.js/Node.js named outright — the only brief in the 24–25 Sep sweep that clears the rate bar. Style guide already exists, so it is a build-to-spec, not a design gamble. Top pick.",
    budgetFlag: "in_range",
    firstSeen: D25,
    briefText:
      "Production-ready corporate website from an existing visual style guide and layout directions, built with Node.js and clean semantic HTML5. Skills: Backend Development, Frontend Development, HTML5, Next.js, Node.js, SEO, Web Design, Web Development. Budget €2,638–4,397.",
  },
  {
    platform: "freelancer",
    title: "Kaspa Credential Verification MVP Build",
    client: "EduTrace",
    url: `${FL}/projects/blockchain/Kaspa-Credential-Verification-MVP-Build.html`,
    reason:
      "Digest 2026-09-25 · €220–660 — scoped first-milestone MVP, clear deliverable, but thin for an MVP build. Probe budget before bidding.",
    budgetFlag: "below",
    firstSeen: D25,
    briefText:
      "Move EduTrace from concept to a working MVP on the Kaspa blockchain. First milestone is a web-based verification portal where anyone can verify a credential. Skills: Blockchain, HTML, JavaScript, MVP Development, PHP, Smart Contracts, Web Development, Website Design. Budget €220–660.",
  },
  {
    platform: "freelancer",
    title: "Ongoing Web Development & Support",
    client: "Freelancer brief",
    url: `${FL}/projects/web-development/Ongoing-Web-Development-Support.html`,
    reason:
      "Digest 2026-09-25 · €13–22/hr — below rate, but it is a retainer lane (continuous work across several sites, API integrations, feature rollouts) rather than a one-off. Worth a rate probe.",
    budgetFlag: "below",
    firstSeen: D25,
    briefText:
      "Continuous attention across several active sites: content and style tweaks, bug hunts, third-party API integrations and occasional larger feature rollouts; workload shifts week to week. Skills: API Integration, CSS, Frontend Development, Full Stack Development, HTML, JavaScript, PHP, Web Development. Budget €13–22/hr.",
  },
  {
    platform: "freelancer",
    title: "Elegant Responsive Jewellery Website",
    client: "Jewellery line",
    url: `${FL}/projects/web-development/Elegant-Responsive-Jewellery-Website.html`,
    reason:
      "Digest 2026-09-25 · €115–344 — below rate, but a quiet-luxury catalogue build is adjacent to the Stone Galleriem work. Portfolio fit, not budget fit.",
    budgetFlag: "below",
    firstSeen: D25,
    briefText:
      "Online showcase for a jewellery line — rings, necklaces, bracelets, earrings, with scope for headpieces later; the site must feel as refined as the pieces. Skills: CMS, CSS, HTML, JavaScript, Magento, PHP, Shopify, Web Development, Website Design, WooCommerce. Budget €115–344.",
  },
  {
    platform: "freelancer",
    title: "Fix App Blank Screen Issue",
    client: "Freelancer brief",
    url: `${FL}/projects/debugging/Fix-App-Blank-Screen-Issue.html`,
    reason:
      "Digest 2026-09-24 · €115–344 — below rate for the band, but a bounded diagnosis job with source access; fast in and out.",
    budgetFlag: "below",
    firstSeen: D24,
    briefText:
      "Mobile app shows a blank screen on launch; diagnose and resolve the root cause with full source code and build logs provided. Skills: Debugging, Documentation, iOS, iPhone, Mobile App Development, PHP, Software Testing. Budget €115–344.",
  },
  {
    platform: "freelancer",
    title: "HubSpot CRM Marketing Automation",
    client: "Freelancer brief",
    url: `${FL}/projects/hubspot/HubSpot-CRM-Marketing-Automation.html`,
    reason:
      "Digest 2026-09-24 · €9–32/hr — automation lane and the top of the band is workable, but the floor is far below rate. Probe before bidding.",
    budgetFlag: "below",
    firstSeen: D24,
    briefText:
      "Build out smart automation in an existing HubSpot CRM so contacts move through a defined journey without manual effort. Skills: Automation, CRM, Email Marketing, Google Adwords, Hubspot, Internet Marketing, Lead Generation, Marketing, Sales, Workflow Automation. Budget €9–32/hr.",
  },
  {
    platform: "freelancer",
    title: "Launch Two WordPress Showcase Sites",
    client: "Freelancer brief",
    url: `${FL}/projects/web-development/Launch-Two-WordPress-Showcase-Sites.html`,
    reason:
      "Digest 2026-09-24 · €154–463 for two sites — WordPress is off-lane and the per-site figure is low. Listed for completeness; down-rank.",
    budgetFlag: "below",
    firstSeen: D24,
    briefText:
      "Two GoDaddy domains to be built out as modern, sleek, light and fast WordPress business showcase sites. Skills: DNS, GoDaddy, Graphic Design, HTML, SEO, Web Development, Website Design, WordPress. Budget €154–463.",
  },
];

/* ── Refresh ───────────────────────────────────────────────────────────── */

/** Insert an activity only if this gig has no activity with that title. */
async function addActivityOnce(
  tx: Tx,
  gigId: string,
  ev: { type: string; title: string; body?: string; at: Date; source: string },
): Promise<boolean> {
  const existing = await tx
    .select({ id: activities.id })
    .from(activities)
    .where(and(eq(activities.gigId, gigId), eq(activities.title, ev.title)))
    .all();
  if (existing.length > 0) return false;
  await tx
    .insert(activities)
    .values({
      id: randomUUID(),
      gigId,
      type: ev.type,
      title: ev.title,
      body: ev.body ?? null,
      occurredAt: ev.at,
      source: ev.source,
    })
    .run();
  return true;
}

async function main(): Promise<void> {
  const client = createClient({ url });
  const log: string[] = [];
  try {
    const db: Db = drizzle(client, { schema });
    await db.transaction(async (tx) => {
      /* 1. Drop dead leads. Activities cascade with the gig. */
      const deadGigs = await tx
        .select({ id: gigs.id, t: gigs.gigTitle })
        .from(gigs)
        .where(inArray(gigs.gigTitle, DEAD_GIG_TITLES))
        .all();
      for (const g of deadGigs) {
        await tx.delete(gigs).where(eq(gigs.id, g.id)).run();
        log.push(`− gig dropped: ${g.t}`);
      }
      for (const u of DEAD_SCOUT_URLS) {
        const hit = await tx
          .select({ t: scoutGigs.title })
          .from(scoutGigs)
          .where(eq(scoutGigs.url, u))
          .all();
        if (hit.length === 0) continue;
        await tx.delete(scoutGigs).where(eq(scoutGigs.url, u)).run();
        log.push(`− discover dropped: ${hit[0].t}`);
      }

      /* 2. Close what aged out, keeping the proposal. */
      const aged = await tx
        .select({ id: gigs.id, status: gigs.status })
        .from(gigs)
        .where(eq(gigs.gigTitle, AGED_OUT.gigTitle))
        .all();
      if (aged.length > 0 && aged[0].status !== AGED_OUT.status) {
        await tx
          .update(gigs)
          .set({
            status: AGED_OUT.status,
            closedReason: AGED_OUT.closedReason,
            closedAt: SWEPT_AT,
            nextAction: null,
            nextActionDue: null,
            lastActivityAt: SWEPT_AT,
            updatedAt: SWEPT_AT,
          })
          .where(eq(gigs.id, aged[0].id))
          .run();
        log.push(`~ closed (${AGED_OUT.status}): ${AGED_OUT.gigTitle}`);
      }
      if (aged.length > 0) {
        await addActivityOnce(tx, aged[0].id, {
          type: "status_change",
          title: AGED_OUT.activityTitle,
          body: AGED_OUT.activityBody,
          at: SWEPT_AT,
          source: "manual",
        });
      }

      /* 3. Re-date the stalled engagement. */
      const stalled = await tx
        .select({ id: gigs.id })
        .from(gigs)
        .where(eq(gigs.gigTitle, STALLED.gigTitle))
        .all();
      if (stalled.length > 0) {
        await tx
          .update(gigs)
          .set({
            nextAction: STALLED.nextAction,
            nextActionDue: STALLED.nextActionDue,
            updatedAt: SWEPT_AT,
          })
          .where(eq(gigs.id, stalled[0].id))
          .run();
        const added = await addActivityOnce(tx, stalled[0].id, {
          type: "note",
          title: STALLED.activityTitle,
          body: STALLED.activityBody,
          at: SWEPT_AT,
          source: "manual",
        });
        // The UPDATE above is a no-op on a re-run; only the first pass, which
        // is also the one that files the stall note, is worth reporting.
        if (added) log.push(`~ re-dated (+ stall note): ${STALLED.gigTitle}`);
      }

      /* 4. Add the WAYUP engagement. */
      const existingWayup = await tx
        .select({ id: gigs.id })
        .from(gigs)
        .where(eq(gigs.gigTitle, WAYUP.gigTitle))
        .all();
      const wayupId = existingWayup[0]?.id ?? randomUUID();
      if (existingWayup.length === 0) {
        await tx
          .insert(gigs)
          .values({
            id: wayupId,
            client: WAYUP.client,
            gigTitle: WAYUP.gigTitle,
            platform: WAYUP.platform,
            budgetFit: WAYUP.budgetFit,
            location: WAYUP.location,
            engagement: WAYUP.engagement,
            scope: WAYUP.scope,
            status: WAYUP.status,
            wonAt: WAYUP.wonAt,
            lastActivityAt: WAYUP.lastActivityAt,
            nextAction: WAYUP.nextAction,
            nextActionDue: WAYUP.nextActionDue,
            notes: WAYUP.notes,
            createdAt: SWEPT_AT,
            updatedAt: SWEPT_AT,
          })
          .run();
        log.push(`+ gig added: ${WAYUP.client} — ${WAYUP.gigTitle} [won]`);
      }
      for (const ev of WAYUP.timeline) await addActivityOnce(tx, wayupId, ev);

      /* 4b. A closed gig must not carry an open next action — it keeps a dead
         task alive in every queue and due-date view. */
      const staleTasks = await tx
        .select({ id: gigs.id, t: gigs.gigTitle })
        .from(gigs)
        .where(
          and(
            inArray(gigs.status, CLOSED_STATUSES),
            isNotNull(gigs.nextAction),
          ),
        )
        .all();
      for (const g of staleTasks) {
        await tx
          .update(gigs)
          .set({ nextAction: null, nextActionDue: null, updatedAt: SWEPT_AT })
          .where(eq(gigs.id, g.id))
          .run();
        log.push(`~ cleared next action on closed gig: ${g.t}`);
      }

      /* 5. Add the fresh Discover feed. */
      for (const s of NEW_SCOUT_GIGS) {
        const hit = await tx
          .select({ id: scoutGigs.id })
          .from(scoutGigs)
          .where(eq(scoutGigs.url, s.url))
          .all();
        if (hit.length > 0) continue;
        await tx
          .insert(scoutGigs)
          .values({
            id: randomUUID(),
            platform: s.platform,
            title: s.title,
            client: s.client,
            url: s.url,
            score: null,
            reason: s.reason,
            budgetFlag: s.budgetFlag,
            firstSeen: s.firstSeen,
            status: "new",
            briefText: s.briefText,
          })
          .run();
        log.push(`+ discover: ${s.title} [${s.budgetFlag}]`);
      }

      /* 6. Record the sweep. */
      await tx
        .insert(syncState)
        .values({
          id: "gmail",
          lastRunAt: SWEPT_AT,
          stats: {
            sweptThrough: "2026-09-25",
            threadsReviewed: 201,
            realClientThreads: 1,
            gigsAdded: 1,
            discoverAdded: NEW_SCOUT_GIGS.length,
            deadLeadsDropped: DEAD_SCOUT_URLS.length + DEAD_GIG_TITLES.length,
          },
        })
        .onConflictDoUpdate({
          target: syncState.id,
          set: {
            lastRunAt: SWEPT_AT,
            stats: {
              sweptThrough: "2026-09-25",
              threadsReviewed: 201,
              realClientThreads: 1,
              gigsAdded: 1,
              discoverAdded: NEW_SCOUT_GIGS.length,
              deadLeadsDropped:
                DEAD_SCOUT_URLS.length + DEAD_GIG_TITLES.length,
            },
          },
        })
        .run();
    });

    if (log.length === 0) console.log("Already up to date — nothing changed.");
    else console.log(log.join("\n"));
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
