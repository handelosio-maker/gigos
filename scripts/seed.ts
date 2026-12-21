/**
 * Manual seed (never runs at boot; must NEVER auto-run in the cloud).
 * Run: npm run db:seed   (or: npx tsx scripts/seed.ts)
 *
 * Seeds a demo freelance pipeline ONLY when the gigs table is empty — a
 * populated database is never touched. Same env resolution as lib/db/index.ts:
 * Turso when TURSO_DATABASE_URL is set, else DATABASE_URL, else file:gigos.db.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import * as schema from "../lib/db/schema";
import { activities, gigs, scoutGigs } from "../lib/db/schema";
import { deriveFitBand } from "../lib/constants";

const url =
  process.env.TURSO_DATABASE_URL ??
  process.env.DATABASE_URL ??
  `file:${path.join(process.cwd(), "gigos.db")}`;
const authToken =
  process.env.TURSO_AUTH_TOKEN ?? process.env.DATABASE_AUTH_TOKEN ?? undefined;

type Db = LibSQLDatabase<typeof schema>;

// SEED_SHIFT_TO_NOW=1 (npm run demo) slides every seeded date forward so the
// latest seeded event (2026-07-20) lands ~1 day ago: the demo always looks current.
const SHIFT_MS =
  process.env.SEED_SHIFT_TO_NOW === "1"
    ? Date.now() - 86_400_000 - Date.parse("2026-07-20T12:00:00Z")
    : 0;
const d = (iso: string) => new Date(Date.parse(iso) + SHIFT_MS);

interface SeedGig {
  client: string;
  gigTitle: string;
  platform: string;
  fitScore: number;
  budgetFit: string; // below | in_range | above | unknown
  location: string;
  engagement: string; // one_off | retainer | part_time | contract
  scope?: string; // micro | small | medium | large
  status: string; // GIGOS-001 §3b keys
  isProposalReady?: boolean;
  pitchVariant?: string;
  proposalPdfPath?: string;
  budget?: string;
  rateType?: string; // fixed | hourly | milestone
  valueAmount?: number;
  proposalSentAt?: Date;
  firstResponseAt?: Date;
  wonAt?: Date;
  deliveredAt?: Date;
  paidAt?: Date;
  lastActivityAt: Date;
  nextAction?: string;
  nextActionDue?: Date;
  closedReason?: string; // price | scope_mismatch | timing | chose_other | ghosted | withdrawn
  closedAt?: Date;
  proposalUrl?: string;
  briefUrl?: string;
  notes: string;
  timeline: { type: string; title: string; body?: string; at: Date; source?: string }[];
}

/**
 * Demo freelance pipeline across every §3b status. On first load this
 * surfaces: Nordic Skincare in discussion (client silent → overdue), Studio
 * Hölm + Kettle proposals ready-not-sent, GHOSTED = 1 (Peppy — expired before
 * you bid), one gig in progress, one delivered awaiting invoice, one paid.
 */
const SEED_GIGS: SeedGig[] = [
  {
    client: "Nordic Skincare",
    gigTitle: "Shopify Plus rebuild",
    platform: "contra",
    fitScore: 88,
    budgetFit: "in_range",
    location: "Remote · EU",
    engagement: "one_off",
    scope: "large",
    status: "in_discussion",
    rateType: "fixed",
    valueAmount: 9500,
    proposalSentAt: d("2026-07-06T09:00:00Z"),
    firstResponseAt: d("2026-07-08T10:30:00Z"),
    lastActivityAt: d("2026-07-09T10:30:00Z"),
    nextAction: "Send revised scope + timeline",
    nextActionDue: d("2026-07-16T09:00:00Z"),
    proposalUrl: "https://contra.com/nordic-skincare/shopify-plus-rebuild",
    briefUrl: "https://contra.com/opportunities/nordic-skincare",
    budget: "$8–11k · fixed",
    pitchVariant: "build-focused",
    notes: "Strongest open gig. Discovery call went well; they want a revised scope. Don't let it go cold.",
    timeline: [
      { type: "email_out", title: "Sent proposal via Contra", at: d("2026-07-06T09:00:00Z"), source: "manual" },
      { type: "email_in", title: "Client replied — wants a scoping call", at: d("2026-07-08T10:30:00Z"), source: "gmail" },
      { type: "status_change", title: "Moved to In discussion", at: d("2026-07-08T10:35:00Z"), source: "system" },
    ],
  },
  {
    client: "Peppy DTC",
    gigTitle: "Quick Shopify tweaks",
    platform: "upwork",
    fitScore: 74,
    budgetFit: "below",
    location: "Remote",
    engagement: "one_off",
    scope: "micro",
    status: "ghosted",
    isProposalReady: true,
    pitchVariant: "build-focused",
    proposalPdfPath: "proposals/peppy.pdf",
    budget: "$1.5–2k · fixed",
    rateType: "fixed",
    closedReason: "ghosted",
    closedAt: d("2026-06-28T23:59:00Z"),
    lastActivityAt: d("2026-06-12T12:00:00Z"),
    notes:
      "THE MISS. Proposal was drafted 06-12 but never sent; the client closed the gig 06-28 while it sat. This is why Gigos exists.",
    timeline: [
      { type: "note", title: "Proposal drafted (build-focused)", at: d("2026-06-12T12:00:00Z"), source: "manual" },
      { type: "reminder", title: "Gig flagged as closing soon", body: "Never actioned.", at: d("2026-06-22T09:00:00Z"), source: "system" },
      { type: "reminder", title: "Gig expired — proposal never sent", at: d("2026-06-28T23:59:00Z"), source: "system" },
    ],
  },
  {
    client: "Studio Hölm",
    gigTitle: "Design-system audit",
    platform: "referral",
    fitScore: 79,
    budgetFit: "in_range",
    location: "Remote",
    engagement: "one_off",
    scope: "medium",
    status: "to_bid",
    isProposalReady: true,
    pitchVariant: "build-focused",
    proposalPdfPath: "proposals/studio-holm.pdf",
    budget: "$4k · fixed",
    rateType: "fixed",
    valueAmount: 4000,
    lastActivityAt: d("2026-07-11T15:00:00Z"),
    nextAction: "Send proposal",
    nextActionDue: d("2026-07-15T09:00:00Z"),
    proposalUrl: "https://studioholm.example/brief",
    notes: "Referral gig. Proposal ready — send it before it ages like Peppy.",
    timeline: [
      { type: "note", title: "Proposal ready — draft done", at: d("2026-07-11T15:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Kettle & Co",
    gigTitle: "Klaviyo email templates",
    platform: "fiverr",
    fitScore: 71,
    budgetFit: "above",
    location: "Remote",
    engagement: "one_off",
    scope: "micro",
    status: "to_bid",
    isProposalReady: true,
    pitchVariant: "design-led",
    proposalPdfPath: "proposals/kettle.pdf",
    budget: "$900 · fixed",
    rateType: "fixed",
    valueAmount: 900,
    lastActivityAt: d("2026-07-10T11:00:00Z"),
    nextAction: "Send proposal",
    nextActionDue: d("2026-07-14T09:00:00Z"),
    proposalUrl: "https://fiverr.com/briefs/kettle-klaviyo",
    notes: "Small but clean scope. Proposal ready. Send this week.",
    timeline: [
      { type: "note", title: "Proposal ready", at: d("2026-07-10T11:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Kestrel Labs",
    gigTitle: "AI onboarding flow (Framer)",
    platform: "upwork",
    fitScore: 76,
    budgetFit: "in_range",
    location: "Remote · US",
    engagement: "one_off",
    scope: "medium",
    status: "proposal_sent",
    rateType: "milestone",
    valueAmount: 5500,
    proposalSentAt: d("2026-07-07T08:00:00Z"),
    lastActivityAt: d("2026-07-07T08:00:00Z"),
    nextAction: "Follow up — client quiet",
    nextActionDue: d("2026-07-14T09:00:00Z"),
    proposalUrl: "https://upwork.com/jobs/aperture-ai-onboarding",
    budget: "$5.5k · milestone",
    notes: "Proposal sent 07-07, no reply yet. Nudge it.",
    timeline: [
      { type: "email_out", title: "Sent proposal via Upwork", at: d("2026-07-07T08:00:00Z"), source: "gmail" },
    ],
  },
  {
    client: "Verdel Health",
    gigTitle: "Landing page + CRO",
    platform: "linkedin",
    fitScore: 68,
    budgetFit: "in_range",
    location: "Remote",
    engagement: "one_off",
    scope: "small",
    status: "proposal_sent",
    rateType: "fixed",
    valueAmount: 3200,
    proposalSentAt: d("2026-07-04T09:00:00Z"),
    firstResponseAt: d("2026-07-06T14:00:00Z"),
    lastActivityAt: d("2026-07-06T14:00:00Z"),
    nextAction: "Answer their budget question",
    nextActionDue: d("2026-07-13T09:00:00Z"),
    budget: "$3.2k · fixed",
    notes: "Client replied asking about budget flexibility. Warm.",
    timeline: [
      { type: "email_out", title: "Sent proposal via LinkedIn", at: d("2026-07-04T09:00:00Z"), source: "gmail" },
      { type: "email_in", title: "Client replied — asked about budget", at: d("2026-07-06T14:00:00Z"), source: "gmail" },
    ],
  },
  {
    client: "Rello Fintech",
    gigTitle: "Webflow → Next.js migration",
    platform: "referral",
    fitScore: 84,
    budgetFit: "in_range",
    location: "Remote · EU",
    engagement: "contract",
    scope: "large",
    status: "in_discussion",
    rateType: "hourly",
    valueAmount: 12000,
    proposalSentAt: d("2026-06-30T08:00:00Z"),
    firstResponseAt: d("2026-07-02T09:00:00Z"),
    lastActivityAt: d("2026-07-09T09:00:00Z"),
    nextAction: "Send SOW + start date",
    nextActionDue: d("2026-07-15T09:00:00Z"),
    budget: "$12k · hourly",
    pitchVariant: "build-focused",
    notes: "Deep in discussion after a strong scoping call. They want a statement of work next.",
    timeline: [
      { type: "email_out", title: "Sent proposal (referral)", at: d("2026-06-30T08:00:00Z"), source: "gmail" },
      { type: "email_in", title: "Client replied — booked a call", at: d("2026-07-02T09:00:00Z"), source: "gmail" },
      { type: "call", title: "Scoping call — went well", at: d("2026-07-09T09:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Bloom & Co",
    gigTitle: "Brand site + headless CMS",
    platform: "repeat-client",
    fitScore: 82,
    budgetFit: "in_range",
    location: "Remote",
    engagement: "one_off",
    scope: "medium",
    status: "won",
    rateType: "milestone",
    valueAmount: 6400,
    proposalSentAt: d("2026-06-24T08:00:00Z"),
    firstResponseAt: d("2026-06-26T10:00:00Z"),
    wonAt: d("2026-06-30T11:00:00Z"),
    lastActivityAt: d("2026-07-08T10:00:00Z"),
    nextAction: "Send deposit invoice · $3,200",
    nextActionDue: d("2026-07-10T09:00:00Z"),
    budget: "$6.4k · milestone",
    notes: "Won — repeat client. Kickoff scheduled; deposit invoice outstanding.",
    timeline: [
      { type: "email_out", title: "Sent proposal (repeat client)", at: d("2026-06-24T08:00:00Z"), source: "gmail" },
      { type: "status_change", title: "Moved to Won", at: d("2026-06-30T11:00:00Z"), source: "manual" },
      { type: "note", title: "Kickoff scheduled", at: d("2026-07-08T10:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Ferro Tools",
    gigTitle: "Ops dashboard build (Next.js)",
    platform: "upwork",
    fitScore: 81,
    budgetFit: "in_range",
    location: "Remote · US",
    engagement: "contract",
    scope: "large",
    status: "in_progress",
    rateType: "hourly",
    valueAmount: 10000,
    proposalSentAt: d("2026-06-15T08:00:00Z"),
    firstResponseAt: d("2026-06-17T09:00:00Z"),
    wonAt: d("2026-06-22T10:00:00Z"),
    lastActivityAt: d("2026-07-10T16:00:00Z"),
    nextAction: "Milestone 2 demo + invoice hours",
    nextActionDue: d("2026-07-17T09:00:00Z"),
    budget: "$10k · hourly",
    pitchVariant: "build-focused",
    notes: "In build. Milestone 1 shipped and approved; M2 demo this week.",
    timeline: [
      { type: "email_out", title: "Sent proposal via Upwork", at: d("2026-06-15T08:00:00Z"), source: "gmail" },
      { type: "status_change", title: "Won — contract signed", at: d("2026-06-22T10:00:00Z"), source: "manual" },
      { type: "note", title: "Milestone 1 approved", at: d("2026-07-10T16:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Atlas Journal",
    gigTitle: "Editorial site redesign",
    platform: "contra",
    fitScore: 77,
    budgetFit: "in_range",
    location: "Remote",
    engagement: "one_off",
    scope: "medium",
    status: "delivered",
    rateType: "fixed",
    valueAmount: 5200,
    proposalSentAt: d("2026-05-28T08:00:00Z"),
    firstResponseAt: d("2026-05-30T09:00:00Z"),
    wonAt: d("2026-06-05T10:00:00Z"),
    deliveredAt: d("2026-07-02T17:00:00Z"),
    lastActivityAt: d("2026-07-02T17:00:00Z"),
    nextAction: "Invoice final 50% · $2,600",
    nextActionDue: d("2026-07-20T09:00:00Z"),
    budget: "$5.2k · fixed",
    notes: "Delivered 07-02, client happy. Final invoice not yet sent — do it.",
    timeline: [
      { type: "status_change", title: "Won", at: d("2026-06-05T10:00:00Z"), source: "manual" },
      { type: "note", title: "Handover call — delivered", at: d("2026-07-02T17:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Mori Ceramics",
    gigTitle: "Shopify store launch",
    platform: "referral",
    fitScore: 85,
    budgetFit: "in_range",
    location: "Remote",
    engagement: "one_off",
    scope: "medium",
    status: "paid",
    rateType: "fixed",
    valueAmount: 4800,
    proposalSentAt: d("2026-05-20T08:00:00Z"),
    firstResponseAt: d("2026-05-22T09:00:00Z"),
    wonAt: d("2026-05-28T10:00:00Z"),
    deliveredAt: d("2026-06-20T15:00:00Z"),
    paidAt: d("2026-06-30T12:00:00Z"),
    lastActivityAt: d("2026-06-30T12:00:00Z"),
    budget: "$4.8k · fixed",
    notes: "Closed clean: launched 06-20, paid in full 06-30. Referral engine works.",
    timeline: [
      { type: "status_change", title: "Won", at: d("2026-05-28T10:00:00Z"), source: "manual" },
      { type: "note", title: "Store launched — delivered", at: d("2026-06-20T15:00:00Z"), source: "manual" },
      { type: "note", title: "Final invoice paid", at: d("2026-06-30T12:00:00Z"), source: "manual" },
    ],
  },
  {
    client: "Kanto SaaS",
    gigTitle: "Analytics dashboard redesign",
    platform: "cold-outreach",
    fitScore: 63,
    budgetFit: "below",
    location: "Remote",
    engagement: "one_off",
    scope: "small",
    status: "lost",
    rateType: "fixed",
    proposalSentAt: d("2026-06-20T08:00:00Z"),
    firstResponseAt: d("2026-06-23T12:00:00Z"),
    closedReason: "chose_other",
    closedAt: d("2026-06-27T13:00:00Z"),
    lastActivityAt: d("2026-06-27T13:00:00Z"),
    budget: "$1.8k · fixed",
    notes: "Lost — went with an in-house hire. Budget was below my rate anyway.",
    timeline: [
      { type: "email_out", title: "Cold-outreach pitch sent", at: d("2026-06-20T08:00:00Z"), source: "gmail" },
      { type: "email_in", title: "Client replied — considering options", at: d("2026-06-23T12:00:00Z"), source: "gmail" },
      { type: "status_change", title: "Lost — hired in-house", at: d("2026-06-27T13:00:00Z"), source: "gmail" },
    ],
  },
];

const SEED_SCOUT_GIGS = [
  {
    platform: "upwork",
    title: "Next.js marketing site + CMS",
    client: "Quillo AI",
    url: "https://upwork.com/jobs/lumen-nextjs-site",
    score: 86,
    reason: "Core lane; Next.js build; clear scope; healthy fixed budget.",
    budgetFlag: "in_range",
    firstSeen: d("2026-07-10T06:00:00Z"),
  },
  {
    platform: "contra",
    title: "Shopify → headless migration",
    client: "Field Notes Co",
    url: "https://contra.com/opportunities/fieldnotes-headless",
    score: 82,
    reason: "Strong build fit; design-to-code; in-budget; async client.",
    budgetFlag: "in_range",
    firstSeen: d("2026-07-11T06:00:00Z"),
  },
  {
    platform: "linkedin",
    title: "Automation: Zapier → custom agent",
    client: "Cobalt Ops",
    url: "https://linkedin.com/jobs/cobalt-automation",
    score: 74,
    reason: "Automation lane; agent integration; budget a bit tight.",
    budgetFlag: "below",
    firstSeen: d("2026-07-09T06:00:00Z"),
  },
  {
    platform: "fiverr",
    title: "Logo + 3 social banners",
    client: "Snack Studio",
    url: "https://fiverr.com/briefs/snack-logo",
    score: 38,
    reason: "Graphic-only, sub-budget, high-competition brief — down-ranked.",
    budgetFlag: "below",
    firstSeen: d("2026-07-07T06:00:00Z"),
  },
];

async function seedIfEmpty(db: Db): Promise<boolean> {
  const existing = await db
    .select({ n: sql<number>`count(*)` })
    .from(gigs)
    .get();
  if (existing && existing.n > 0) return false;

  await db.transaction(async (tx) => {
    for (const a of SEED_GIGS) {
      const id = randomUUID();
      await tx
        .insert(gigs)
        .values({
          id,
          client: a.client,
          gigTitle: a.gigTitle,
          platform: a.platform,
          fitScore: a.fitScore,
          fitBand: deriveFitBand(a.fitScore),
          budgetFit: a.budgetFit,
          location: a.location,
          engagement: a.engagement,
          scope: a.scope ?? null,
          status: a.status,
          isProposalReady: a.isProposalReady ?? false,
          pitchVariant: a.pitchVariant ?? null,
          proposalPdfPath: a.proposalPdfPath ?? null,
          budget: a.budget ?? null,
          rateType: a.rateType ?? null,
          valueAmount: a.valueAmount ?? null,
          proposalUrl: a.proposalUrl ?? null,
          briefUrl: a.briefUrl ?? null,
          proposalSentAt: a.proposalSentAt ?? null,
          firstResponseAt: a.firstResponseAt ?? null,
          wonAt: a.wonAt ?? null,
          deliveredAt: a.deliveredAt ?? null,
          paidAt: a.paidAt ?? null,
          lastActivityAt: a.lastActivityAt,
          nextAction: a.nextAction ?? null,
          nextActionDue: a.nextActionDue ?? null,
          closedReason: a.closedReason ?? null,
          closedAt: a.closedAt ?? null,
          notes: a.notes,
        })
        .run();

      for (const ev of a.timeline) {
        await tx
          .insert(activities)
          .values({
            id: randomUUID(),
            gigId: id,
            type: ev.type,
            title: ev.title,
            body: ev.body ?? null,
            occurredAt: ev.at,
            source: ev.source ?? "manual",
          })
          .run();
      }
    }

    for (const j of SEED_SCOUT_GIGS) {
      await tx
        .insert(scoutGigs)
        .values({ id: randomUUID(), status: "new", ...j })
        .run();
    }
  });
  return true;
}

async function main(): Promise<void> {
  const client = createClient({ url, authToken });
  try {
    const db = drizzle(client, { schema });
    const seeded = await seedIfEmpty(db);
    console.log(
      seeded
        ? `Seeded ${SEED_GIGS.length} gigs + ${SEED_SCOUT_GIGS.length} scout gigs into ${url}`
        : "gigs table is not empty — nothing seeded.",
    );
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
