import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

/**
 * Gigos Control data model — GIGOS-001 §3a.
 * Datetimes are stored as unix-epoch integers (`{ mode: "timestamp" }`) so
 * Drizzle hands JS `Date` objects back and date math in analytics is exact.
 */

export const gigs = sqliteTable(
  "gigs",
  {
    id: text("id").primaryKey(),
    client: text("client").notNull(),
    gigTitle: text("gig_title").notNull(),
    // upwork | fiverr | freelancer | contra | toptal | linkedin |
    // cold-outreach | referral | repeat-client | scraper (Discover promote)
    platform: text("platform").notNull().default("scraper"),
    fitScore: integer("fit_score"), // 0..100 profile match
    fitBand: text("fit_band"), // strong | stretch | skip
    budgetFit: text("budget_fit").notNull().default("unknown"), // below | in_range | above | unknown
    budget: text("budget"), // raw budget text as posted, e.g. "$3–5k fixed"
    rateType: text("rate_type"), // fixed | hourly | milestone
    valueAmount: integer("value_amount"), // numeric value ($) — pipeline value, earnings charts
    location: text("location"),
    engagement: text("engagement"), // one_off | retainer | part_time | contract
    scope: text("scope"), // micro | small | medium | large
    proposalUrl: text("proposal_url"),
    briefUrl: text("brief_url"),
    // sourced | to_bid | proposal_sent | in_discussion | won | in_progress
    //   | delivered | paid | lost | withdrawn | ghosted
    status: text("status").notNull().default("to_bid"),
    isProposalReady: integer("is_proposal_ready", { mode: "boolean" })
      .notNull()
      .default(false),
    pitchVariant: text("pitch_variant"),
    proposalPdfPath: text("proposal_pdf_path"),
    proposalSentAt: integer("proposal_sent_at", { mode: "timestamp" }), // §6 — the denominator for every rate
    firstResponseAt: integer("first_response_at", { mode: "timestamp" }), // first genuine client reply (not auto-ack, not a decline)
    wonAt: integer("won_at", { mode: "timestamp" }),
    deliveredAt: integer("delivered_at", { mode: "timestamp" }),
    paidAt: integer("paid_at", { mode: "timestamp" }),
    lastActivityAt: integer("last_activity_at", { mode: "timestamp" }),
    nextAction: text("next_action"),
    nextActionDue: integer("next_action_due", { mode: "timestamp" }),
    snoozedUntil: integer("snoozed_until", { mode: "timestamp" }), // hides Action Queue cards until this passes
    proposalGrade: text("proposal_grade", { mode: "json" }), // grader output (ProposalGrade)
    proposalGradedAt: integer("proposal_graded_at", { mode: "timestamp" }),
    // price | scope_mismatch | timing | chose_other | ghosted | withdrawn
    closedReason: text("closed_reason"),
    closedAt: integer("closed_at", { mode: "timestamp" }), // makes time-to-loss computable
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("gig_status_idx").on(t.status),
    index("gig_platform_idx").on(t.platform),
  ],
);

export const activities = sqliteTable(
  "activities",
  {
    id: text("id").primaryKey(),
    gigId: text("gig_id")
      .notNull()
      .references(() => gigs.id, { onDelete: "cascade" }),
    // status_change | note | email_in | email_out | call | follow_up | reminder
    type: text("type").notNull(),
    title: text("title"),
    body: text("body"),
    occurredAt: integer("occurred_at", { mode: "timestamp" }).notNull(),
    source: text("source").notNull().default("manual"), // manual | gmail | scraper | system
  },
  (t) => [index("act_gig_idx").on(t.gigId)],
);

export const contacts = sqliteTable("contacts", {
  id: text("id").primaryKey(),
  gigId: text("gig_id")
    .notNull()
    .references(() => gigs.id, { onDelete: "cascade" }),
  name: text("name"),
  role: text("role"),
  email: text("email"),
  linkedin: text("linkedin"),
});

export const scoutGigs = sqliteTable("scout_gigs", {
  id: text("id").primaryKey(),
  platform: text("platform"),
  title: text("title"),
  client: text("client"),
  url: text("url").unique(),
  score: integer("score"),
  reason: text("reason"),
  budgetFlag: text("budget_flag"), // scraper's read on budget fit, pre-promote
  firstSeen: integer("first_seen", { mode: "timestamp" }),
  status: text("status").notNull().default("new"), // new | dismissed | promoted
  promotedGigId: text("promoted_gig_id"),
  briefText: text("brief_text"), // cached plain-text brief from `url`
  briefFetchedAt: integer("brief_fetched_at", { mode: "timestamp" }),
});

/* ==========================================================================
   Gmail → gig-status sync engine (Client Inbox).
   Privacy: subject + snippet + classification only; full bodies are never
   persisted (they live transiently in .gmail-staging for classification).
   ========================================================================== */

export const emailEvents = sqliteTable(
  "email_events",
  {
    id: text("id").primaryKey(),
    gmailMessageId: text("gmail_message_id").notNull().unique(),
    threadId: text("thread_id"),
    sender: text("sender").notNull(),
    subject: text("subject"),
    snippet: text("snippet"),
    receivedAt: integer("received_at", { mode: "timestamp" }).notNull(),
    direction: text("direction").notNull().default("inbound"), // inbound | outbound
    classification: text("classification", { mode: "json" }),
    matchedGigId: text("matched_gig_id"),
    processedAt: integer("processed_at", { mode: "timestamp" }), // null = awaiting classify/match
  },
  (t) => [index("email_thread_idx").on(t.threadId)],
);

export const proposals = sqliteTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    // add_gig | set_status | log_activity | set_first_response
    type: text("type").notNull(),
    gigId: text("gig_id"),
    payload: text("payload", { mode: "json" }).notNull(),
    sourceEmailEventId: text("source_email_event_id")
      .notNull()
      .references(() => emailEvents.id, { onDelete: "cascade" }),
    confidence: real("confidence").notNull().default(0),
    status: text("status").notNull().default("pending"), // pending | accepted | dismissed
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  },
  (t) => [index("proposal_status_idx").on(t.status)],
);

export const syncState = sqliteTable("sync_state", {
  id: text("id").primaryKey(), // source name, e.g. "gmail"
  lastCursor: text("last_cursor"), // ISO date of newest ingested email
  lastRunAt: integer("last_run_at", { mode: "timestamp" }),
  stats: text("stats", { mode: "json" }),
});

export type EmailEvent = typeof emailEvents.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;

export type Gig = typeof gigs.$inferSelect;
export type NewGig = typeof gigs.$inferInsert;
export type Activity = typeof activities.$inferSelect;
export type NewActivity = typeof activities.$inferInsert;
export type Contact = typeof contacts.$inferSelect;
export type ScoutGig = typeof scoutGigs.$inferSelect;
export type NewScoutGig = typeof scoutGigs.$inferInsert;
