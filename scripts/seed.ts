/**
 * JOBDASH-003 §1 — manual seed (moved out of the boot path in lib/db/index.ts;
 * it must NEVER auto-run in the cloud).
 * Run: npm run db:seed   (or: npx tsx scripts/seed.ts)
 *
 * Seeds Pranav's real pipeline as of 2026-07-11 (JOBDASH-001 §10) ONLY when
 * the applications table is empty — a populated database is never touched.
 * Same env resolution as lib/db/index.ts: Turso when TURSO_DATABASE_URL is
 * set, else DATABASE_URL, else the local file:gigos.db.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import * as schema from "../lib/db/schema";
import { activities, applications, scoutJobs } from "../lib/db/schema";
import { deriveFitBand } from "../lib/constants";

const url =
  process.env.TURSO_DATABASE_URL ??
  process.env.DATABASE_URL ??
  `file:${path.join(process.cwd(), "gigos.db")}`;
const authToken =
  process.env.TURSO_AUTH_TOKEN ?? process.env.DATABASE_AUTH_TOKEN ?? undefined;

type Db = LibSQLDatabase<typeof schema>;

const d = (iso: string) => new Date(iso);

interface SeedApp {
  company: string;
  roleTitle: string;
  source: string;
  fitScore: number;
  germanReq: string;
  location: string;
  workMode: string;
  seniority?: string;
  status: string;
  isKitReady?: boolean;
  resumeVariant?: string;
  coverPath?: string;
  salaryRange?: string;
  appliedAt?: Date;
  firstResponseAt?: Date;
  lastActivityAt: Date;
  nextAction?: string;
  nextActionDue?: Date;
  closedReason?: string;
  closedAt?: Date;
  applyUrl?: string;
  jdUrl?: string;
  notes: string;
  timeline: { type: string; title: string; body?: string; at: Date; source?: string }[];
}

/**
 * Demo freelance pipeline. On first load this surfaces: Nordic Skincare in
 * discussion (client silent → overdue), Studio Hölm + Kettle proposals
 * ready-not-sent, and GHOSTED = 1 (Peppy — expired before you bid).
 * NOTE: `germanReq` is the budget-fit column (none=in budget · bonus=flexible
 * · de_en=tight · native=below rate); status keys are the pipeline-engine keys
 * (to_apply=To bid · applied=Proposal sent · screening=In discussion ·
 * interview=Shortlisted · offer=Won · expired_missed=Ghosted).
 */
const SEED_APPS: SeedApp[] = [
  {
    company: "Nordic Skincare",
    roleTitle: "Shopify Plus rebuild",
    source: "contra",
    fitScore: 88,
    germanReq: "none",
    location: "Remote · EU",
    workMode: "remote",
    seniority: "senior",
    status: "screening",
    appliedAt: d("2026-07-06T09:00:00Z"),
    firstResponseAt: d("2026-07-08T10:30:00Z"),
    lastActivityAt: d("2026-07-09T10:30:00Z"),
    nextAction: "Send revised scope + timeline",
    nextActionDue: d("2026-07-16T09:00:00Z"),
    applyUrl: "https://contra.com/nordic-skincare/shopify-plus-rebuild",
    jdUrl: "https://contra.com/opportunities/nordic-skincare",
    salaryRange: "$8–11k · fixed",
    resumeVariant: "build-focused",
    notes: "Strongest open gig. Discovery call went well; they want a revised scope. Don't let it go cold.",
    timeline: [
      { type: "email_out", title: "Sent proposal via Contra", at: d("2026-07-06T09:00:00Z"), source: "manual" },
      { type: "email_in", title: "Client replied — wants a scoping call", at: d("2026-07-08T10:30:00Z"), source: "gmail" },
      { type: "status_change", title: "Moved to In discussion", at: d("2026-07-08T10:35:00Z"), source: "system" },
    ],
  },
  {
    company: "Peppy DTC",
    roleTitle: "Quick Shopify tweaks",
    source: "upwork",
    fitScore: 74,
    germanReq: "de_en",
    location: "Remote",
    workMode: "remote",
    seniority: "mid",
    status: "expired_missed",
    isKitReady: true,
    resumeVariant: "build-focused",
    coverPath: "proposals/peppy.pdf",
    salaryRange: "$1.5–2k · fixed",
    closedReason: "expired_missed",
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
    company: "Studio Hölm",
    roleTitle: "Design-system audit",
    source: "referral",
    fitScore: 79,
    germanReq: "none",
    location: "Remote",
    workMode: "remote",
    seniority: "senior",
    status: "to_apply",
    isKitReady: true,
    resumeVariant: "build-focused",
    coverPath: "proposals/studio-holm.pdf",
    salaryRange: "$4k · fixed",
    lastActivityAt: d("2026-07-11T15:00:00Z"),
    nextAction: "Send proposal",
    nextActionDue: d("2026-07-15T09:00:00Z"),
    applyUrl: "https://studioholm.example/brief",
    notes: "Referral gig. Proposal ready — send it before it ages like Peppy.",
    timeline: [
      { type: "note", title: "Proposal ready — draft done", at: d("2026-07-11T15:00:00Z"), source: "manual" },
    ],
  },
  {
    company: "Kettle & Co",
    roleTitle: "Klaviyo email templates",
    source: "fiverr",
    fitScore: 71,
    germanReq: "bonus",
    location: "Remote",
    workMode: "remote",
    seniority: "mid",
    status: "to_apply",
    isKitReady: true,
    resumeVariant: "design-led",
    coverPath: "proposals/kettle.pdf",
    salaryRange: "$900 · fixed",
    lastActivityAt: d("2026-07-10T11:00:00Z"),
    nextAction: "Send proposal",
    nextActionDue: d("2026-07-14T09:00:00Z"),
    applyUrl: "https://fiverr.com/briefs/kettle-klaviyo",
    notes: "Small but clean scope. Proposal ready. Send this week.",
    timeline: [
      { type: "note", title: "Proposal ready", at: d("2026-07-10T11:00:00Z"), source: "manual" },
    ],
  },
  {
    company: "Aperture Labs",
    roleTitle: "AI onboarding flow (Framer)",
    source: "upwork",
    fitScore: 76,
    germanReq: "none",
    location: "Remote · US",
    workMode: "remote",
    seniority: "senior",
    status: "applied",
    appliedAt: d("2026-07-07T08:00:00Z"),
    lastActivityAt: d("2026-07-07T08:00:00Z"),
    nextAction: "Follow up — client quiet",
    nextActionDue: d("2026-07-14T09:00:00Z"),
    applyUrl: "https://upwork.com/jobs/aperture-ai-onboarding",
    salaryRange: "$5.5k · milestone",
    notes: "Proposal sent 07-07, no reply yet. Nudge it.",
    timeline: [
      { type: "email_out", title: "Sent proposal via Upwork", at: d("2026-07-07T08:00:00Z"), source: "gmail" },
    ],
  },
  {
    company: "Vanta Health",
    roleTitle: "Landing page + CRO",
    source: "linkedin",
    fitScore: 68,
    germanReq: "none",
    location: "Remote",
    workMode: "remote",
    seniority: "mid",
    status: "applied",
    appliedAt: d("2026-07-04T09:00:00Z"),
    firstResponseAt: d("2026-07-06T14:00:00Z"),
    lastActivityAt: d("2026-07-06T14:00:00Z"),
    nextAction: "Answer their budget question",
    nextActionDue: d("2026-07-13T09:00:00Z"),
    salaryRange: "$3.2k · fixed",
    notes: "Client replied asking about budget flexibility. Warm.",
    timeline: [
      { type: "email_out", title: "Sent proposal via LinkedIn", at: d("2026-07-04T09:00:00Z"), source: "gmail" },
      { type: "email_in", title: "Client replied — asked about budget", at: d("2026-07-06T14:00:00Z"), source: "gmail" },
    ],
  },
  {
    company: "Rello Fintech",
    roleTitle: "Webflow → Next.js migration",
    source: "referral",
    fitScore: 84,
    germanReq: "none",
    location: "Remote · EU",
    workMode: "remote",
    seniority: "senior",
    status: "interview",
    appliedAt: d("2026-06-30T08:00:00Z"),
    firstResponseAt: d("2026-07-02T09:00:00Z"),
    lastActivityAt: d("2026-07-09T09:00:00Z"),
    nextAction: "Send SOW + start date",
    nextActionDue: d("2026-07-15T09:00:00Z"),
    salaryRange: "$12k · hourly",
    resumeVariant: "build-focused",
    notes: "Shortlisted after a strong call. They want a statement of work next.",
    timeline: [
      { type: "email_out", title: "Sent proposal (referral)", at: d("2026-06-30T08:00:00Z"), source: "gmail" },
      { type: "email_in", title: "Client replied — booked a call", at: d("2026-07-02T09:00:00Z"), source: "gmail" },
      { type: "interview", title: "Scoping call — went well", at: d("2026-07-09T09:00:00Z"), source: "manual" },
    ],
  },
  {
    company: "Bloom & Co",
    roleTitle: "Brand site + headless CMS",
    source: "repeat-client",
    fitScore: 82,
    germanReq: "none",
    location: "Remote",
    workMode: "remote",
    seniority: "senior",
    status: "offer",
    appliedAt: d("2026-06-24T08:00:00Z"),
    firstResponseAt: d("2026-06-26T10:00:00Z"),
    lastActivityAt: d("2026-07-08T10:00:00Z"),
    nextAction: "Send invoice reminder · $3,200",
    nextActionDue: d("2026-07-10T09:00:00Z"),
    salaryRange: "$6.4k · milestone",
    notes: "Won — repeat client. Milestone 1 approved; deposit invoice outstanding.",
    timeline: [
      { type: "email_out", title: "Sent proposal (repeat client)", at: d("2026-06-24T08:00:00Z"), source: "gmail" },
      { type: "status_change", title: "Moved to Won", at: d("2026-06-30T11:00:00Z"), source: "manual" },
      { type: "note", title: "Milestone 1 approved", at: d("2026-07-08T10:00:00Z"), source: "manual" },
    ],
  },
  {
    company: "Kanto SaaS",
    roleTitle: "Analytics dashboard redesign",
    source: "cold-outreach",
    fitScore: 63,
    germanReq: "native",
    location: "Remote",
    workMode: "remote",
    seniority: "mid",
    status: "rejected",
    appliedAt: d("2026-06-20T08:00:00Z"),
    firstResponseAt: d("2026-06-23T12:00:00Z"),
    closedReason: "rejected",
    closedAt: d("2026-06-27T13:00:00Z"),
    lastActivityAt: d("2026-06-27T13:00:00Z"),
    notes: "Lost — went with an in-house hire. Budget was below my rate anyway.",
    timeline: [
      { type: "email_out", title: "Cold-outreach pitch sent", at: d("2026-06-20T08:00:00Z"), source: "gmail" },
      { type: "email_in", title: "Client replied — considering options", at: d("2026-06-23T12:00:00Z"), source: "gmail" },
      { type: "status_change", title: "Lost — hired in-house", at: d("2026-06-27T13:00:00Z"), source: "gmail" },
    ],
  },
];

const SEED_SCOUT_JOBS = [
  {
    source: "upwork",
    title: "Next.js marketing site + CMS",
    company: "Lumen AI",
    url: "https://upwork.com/jobs/lumen-nextjs-site",
    score: 86,
    reason: "Core lane; Next.js build; clear scope; healthy fixed budget.",
    languageFlag: "none",
    firstSeen: d("2026-07-10T06:00:00Z"),
  },
  {
    source: "contra",
    title: "Shopify → headless migration",
    company: "Field Notes Co",
    url: "https://contra.com/opportunities/fieldnotes-headless",
    score: 82,
    reason: "Strong build fit; design-to-code; in-budget; async client.",
    languageFlag: "none",
    firstSeen: d("2026-07-11T06:00:00Z"),
  },
  {
    source: "linkedin",
    title: "Automation: Zapier → custom agent",
    company: "Cobalt Ops",
    url: "https://linkedin.com/jobs/cobalt-automation",
    score: 74,
    reason: "Automation lane; agent integration; budget a bit tight.",
    languageFlag: "de_en",
    firstSeen: d("2026-07-09T06:00:00Z"),
  },
  {
    source: "fiverr",
    title: "Logo + 3 social banners",
    company: "Snack Studio",
    url: "https://fiverr.com/briefs/snack-logo",
    score: 38,
    reason: "Graphic-only, sub-budget, high-competition brief — down-ranked.",
    languageFlag: "native",
    firstSeen: d("2026-07-07T06:00:00Z"),
  },
];

async function seedIfEmpty(db: Db): Promise<boolean> {
  const existing = await db
    .select({ n: sql<number>`count(*)` })
    .from(applications)
    .get();
  if (existing && existing.n > 0) return false;

  await db.transaction(async (tx) => {
    for (const a of SEED_APPS) {
      const id = randomUUID();
      await tx
        .insert(applications)
        .values({
          id,
          company: a.company,
          roleTitle: a.roleTitle,
          source: a.source,
          fitScore: a.fitScore,
          fitBand: deriveFitBand(a.fitScore),
          germanReq: a.germanReq,
          location: a.location,
          workMode: a.workMode,
          seniority: a.seniority ?? null,
          status: a.status,
          isKitReady: a.isKitReady ?? false,
          resumeVariant: a.resumeVariant ?? null,
          coverPath: a.coverPath ?? null,
          salaryRange: a.salaryRange ?? null,
          applyUrl: a.applyUrl ?? null,
          jdUrl: a.jdUrl ?? null,
          appliedAt: a.appliedAt ?? null,
          firstResponseAt: a.firstResponseAt ?? null,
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
            applicationId: id,
            type: ev.type,
            title: ev.title,
            body: ev.body ?? null,
            occurredAt: ev.at,
            source: ev.source ?? "manual",
          })
          .run();
      }
    }

    for (const j of SEED_SCOUT_JOBS) {
      await tx
        .insert(scoutJobs)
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
        ? `Seeded ${SEED_APPS.length} applications + ${SEED_SCOUT_JOBS.length} scout jobs into ${url}`
        : "applications table is not empty — nothing seeded.",
    );
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
