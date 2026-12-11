/**
 * One-shot: replace the demo seed with Pranav's REAL freelance data
 * (sources: Gmail sweep 2026-07-18 + known live engagements). Facts only —
 * unknown budgets/values stay null; nothing is estimated.
 * Run: npx tsx scripts/fill-real.ts
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../lib/db/schema";
import { activities, gigs, scoutGigs } from "../lib/db/schema";

const url =
  process.env.TURSO_DATABASE_URL ??
  process.env.DATABASE_URL ??
  `file:${path.join(process.cwd(), "gigos.db")}`;

type Db = LibSQLDatabase<typeof schema>;
const d = (iso: string) => new Date(iso);

/* ── Real pipeline ─────────────────────────────────────────────────────── */

const REAL_GIGS = [
  {
    client: "DeRISC (via Manahil M.)",
    gigTitle: "Document verification visit — Berliner Sparkasse",
    platform: "freelancer",
    fitScore: null as number | null,
    budgetFit: "unknown",
    location: "Alexanderplatz 2, Berlin (in person)",
    engagement: "one_off",
    scope: "micro",
    status: "to_bid",
    proposalUrl: "https://www.freelancer.com/messages/thread/428232855",
    lastActivityAt: d("2026-07-16T11:22:15Z"),
    nextAction: "Vet legitimacy, then reply to Manahil M.",
    nextActionDue: d("2026-07-19T09:00:00Z"),
    notes:
      "Inbound DM on Freelancer.com (2026-07-16, Manahil M. @manahilm28 for DeRISC, background-screening company): document verification at Berliner Sparkasse, Alexanderplatz 2 — requires an in-person bank visit. No budget stated. ⚠️ Vet before engaging: unsolicited in-person bank/document tasks via freelance DMs are a common fraud pattern — verify DeRISC + the engagement in writing first.",
    timeline: [
      {
        type: "email_in",
        title: "Inbound Freelancer DM from Manahil M. (DeRISC)",
        body: "Document verification with Berliner Sparkasse, in-person, Berlin. No budget stated.",
        at: d("2026-07-16T11:22:15Z"),
        source: "gmail",
      },
    ],
  },
  {
    client: "Pushkar Kumawat — Stone Galleriem",
    gigTitle: "Brand kit: symbol + wordmark logo system",
    platform: "referral",
    fitScore: null as number | null,
    budgetFit: "unknown",
    location: "Bengaluru · remote",
    engagement: "one_off",
    scope: "medium",
    status: "in_progress",
    lastActivityAt: d("2026-07-16T12:00:00Z"),
    nextAction: "Nudge Pushkar for symbol + finish + ground pick (wants bright metallic gold)",
    nextActionDue: d("2026-07-21T09:00:00Z"),
    notes:
      "Quiet-luxury brand kit for Pushkar's Bengaluru stone showroom. Name resolved 2026-07-16: STONE GALLERIEM. Logo direction pivoted to symbol + wordmark; interactive 96-combo routes board is live on the Artifact — waiting on his symbol/finish/ground pick. Commercial terms not recorded here (fill budget/value when agreed).",
    timeline: [
      {
        type: "note",
        title: "Name locked: STONE GALLERIEM",
        at: d("2026-07-16T12:00:00Z"),
        source: "manual",
      },
      {
        type: "note",
        title: "96-combo logo routes board shared, awaiting pick",
        at: d("2026-07-16T12:05:00Z"),
        source: "manual",
      },
    ],
  },
];

/* ── Real Discover feed — Freelancer.com daily digest, 2026-07-16 ──────── */

const FL = "https://www.freelancer.com";
const SEEN = d("2026-07-16T02:43:51Z");

const REAL_SCOUT_GIGS = [
  {
    platform: "freelancer",
    title: "MedicoLegal Case Management App",
    client: "Freelancer brief",
    url: `${FL}/projects/android/MedicoLegal-Case-Management-App.html`,
    score: null as number | null,
    reason: "Digest 2026-07-16 · budget €2,263–4,527 — healthiest budget in the sweep; web + mobile secure case workflow.",
    budgetFlag: "in_range",
    firstSeen: SEEN,
    briefText:
      "Web and mobile app for doctors to handle medico-legal cases end to end: secure case-management workflow, new-file intake pulling the patient's full clinical record, encryption, role-based access. Skills: API development, database management, encryption, mobile, PHP, security, UI. Budget €2,263–4,527.",
  },
  {
    platform: "freelancer",
    title: "Modern Lead-Gen Website Build",
    client: "Digital media company",
    url: `${FL}/projects/web-development/Modern-Lead-Gen-Website-Build.html`,
    score: null,
    reason: "Digest 2026-07-16 · Next.js listed; premium lead-gen positioning — core lane, but posted budget band is low (€14–113).",
    budgetFlag: "below",
    firstSeen: SEEN,
    briefText:
      "Sleek, premium website to position a digital media company and convert traffic into leads. Must feel cutting-edge yet load instantly, fully responsive. Skills: HTML, Next.js, PHP, UI/UX, WordPress. Posted budget €14–113 (Freelancer default band — probe real budget before bidding).",
  },
  {
    platform: "freelancer",
    title: "QR Code Generation Website",
    client: "Australian customer-QR service",
    url: `${FL}/projects/web-development/Code-Generation-Website.html`,
    score: null,
    reason: "Digest 2026-07-16 · €152–457; small web app, clear scope, budget thin for the feature list.",
    budgetFlag: "below",
    firstSeen: SEEN,
    briefText:
      "Website generating QR codes for businesses in Australia — business details, menu/product links, user accounts. Skills: API, JS, UI/UX, web app. Budget €152–457.",
  },
  {
    platform: "freelancer",
    title: "SEO-Friendly Job Portal Website (jobs-only ClickIndia)",
    client: "Freelancer brief",
    url: `${FL}/projects/laravel/Job-Listing-Website-classified.html`,
    score: null,
    reason: "Digest 2026-07-16 · Laravel stack (off-lane) and €14–113 band — down-rank.",
    budgetFlag: "below",
    firstSeen: SEEN,
    briefText:
      "Responsive, fast, SEO-friendly job portal (candidate registration, postings, no classifieds). Skills: Laravel, MySQL, PHP, REST API, SEO, Bootstrap/Tailwind. Budget €14–113.",
  },
  {
    platform: "freelancer",
    title: "Cybersecurity Service Website Development",
    client: "Cybersecurity provider",
    url: `${FL}/projects/cms/Cybersecurity-Service-Website.html`,
    score: null,
    reason: "Digest 2026-07-16 · €7–11/hr — far below rate; skip unless budget probes higher.",
    budgetFlag: "below",
    firstSeen: SEEN,
    briefText:
      "Clean, modern site positioning a trusted cybersecurity provider + exclusive downloadable password-management tool. Skills: CMS, WordPress, SEO. €7–11/hr.",
  },
  {
    platform: "freelancer",
    title: "Links need completing (site fix)",
    client: "Freelancer brief",
    url: `${FL}/projects/web-development/Links-need-completing.html`,
    score: null,
    reason: "Digest 2026-07-16 · €6–12/hr micro-fix — below rate, high-churn.",
    budgetFlag: "below",
    firstSeen: SEEN,
    briefText:
      "Fix missing internal/external links; acceptance criteria: correct targets, no other changes. €6–12/hr. Skills: HTML, PHP, WordPress.",
  },
];

/* ── Fill ──────────────────────────────────────────────────────────────── */

async function main(): Promise<void> {
  const client = createClient({ url });
  try {
    const db: Db = drizzle(client, { schema });
    await db.transaction(async (tx) => {
      await tx.delete(activities).run();
      await tx.delete(scoutGigs).run();
      await tx.delete(gigs).run();

      for (const g of REAL_GIGS) {
        const id = randomUUID();
        await tx
          .insert(gigs)
          .values({
            id,
            client: g.client,
            gigTitle: g.gigTitle,
            platform: g.platform,
            fitScore: g.fitScore,
            fitBand: null,
            budgetFit: g.budgetFit,
            location: g.location,
            engagement: g.engagement,
            scope: g.scope,
            status: g.status,
            proposalUrl: g.proposalUrl ?? null,
            lastActivityAt: g.lastActivityAt,
            nextAction: g.nextAction,
            nextActionDue: g.nextActionDue,
            notes: g.notes,
          })
          .run();
        for (const ev of g.timeline) {
          await tx
            .insert(activities)
            .values({
              id: randomUUID(),
              gigId: id,
              type: ev.type,
              title: ev.title,
              // Not every timeline entry carries a body, so the literals widen
              // to a union without the key — narrow before reading it.
              body: "body" in ev ? ev.body : null,
              occurredAt: ev.at,
              source: ev.source,
            })
            .run();
        }
      }

      for (const s of REAL_SCOUT_GIGS) {
        await tx
          .insert(scoutGigs)
          .values({ id: randomUUID(), status: "new", briefFetchedAt: null, ...s })
          .run();
      }
    });
    console.log(
      `Real fill: ${REAL_GIGS.length} pipeline gigs + ${REAL_SCOUT_GIGS.length} Discover briefs into ${url}`,
    );
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
