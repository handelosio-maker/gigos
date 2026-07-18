import "server-only";
import { and, count, desc, eq, getTableColumns, gte, inArray, ne, sql } from "drizzle-orm";
import { db } from "./db";
import { activities, gigs, emailEvents, proposals, scoutGigs, syncState } from "./db/schema";
import { ACTIVE_STATUSES, BOARD_COLUMNS, CLOSED_STATUSES, DONE_STATUSES } from "./constants";
import { buildActionQueue } from "./action-queue";
import type { Activity, Gig, Proposal, ScoutGig } from "./db/schema";
import type { NavCounts } from "@/components/app-shell";

function scalar(row: { n: number } | undefined): number {
  return row?.n ?? 0;
}

/** Counts for the sidebar badges. `actions` = live Action Queue length. */
export async function getNavCounts(): Promise<NavCounts> {
  const [activeRow, triageRow, apps, pendingRow] = await Promise.all([
    db
      .select({ n: count() })
      .from(gigs)
      .where(inArray(gigs.status, ACTIVE_STATUSES))
      .get(),
    db
      .select({ n: count() })
      .from(scoutGigs)
      .where(eq(scoutGigs.status, "new"))
      .get(),
    getAllApplications(),
    db
      .select({ n: count() })
      .from(proposals)
      .where(eq(proposals.status, "pending"))
      .get(),
  ]);

  return {
    active: scalar(activeRow),
    triage: scalar(triageRow),
    actions: buildActionQueue(apps).length,
    proposals: scalar(pendingRow),
  };
}

/** All gigs, most-recently-active first. */
export async function getAllApplications(): Promise<Gig[]> {
  return db.select().from(gigs).orderBy(desc(gigs.lastActivityAt)).all();
}

export async function getApplicationById(id: string): Promise<Gig | undefined> {
  return db.select().from(gigs).where(eq(gigs.id, id)).get();
}

export interface BoardApplication extends Gig {
  /** When the card entered its current stage (latest status_change, else applied/created). */
  stageEnteredAt: Date | null;
}

/** Applications for the board (5 live columns + closed tray; excludes triage `sourced`). */
export async function getBoardApplications(): Promise<BoardApplication[]> {
  const apps = await db
    .select()
    .from(gigs)
    .where(inArray(gigs.status, [...BOARD_COLUMNS, ...DONE_STATUSES, ...CLOSED_STATUSES]))
    .orderBy(desc(gigs.lastActivityAt))
    .all();

  const stageRows = await db
    .select({
      appId: activities.gigId,
      at: sql<number>`max(${activities.occurredAt})`,
    })
    .from(activities)
    .where(eq(activities.type, "status_change"))
    .groupBy(activities.gigId)
    .all();

  const stageMap = new Map(stageRows.map((r) => [r.appId, r.at]));

  return apps.map((a) => {
    const sec = stageMap.get(a.id);
    const stageEnteredAt = sec ? new Date(sec * 1000) : (a.proposalSentAt ?? a.createdAt);
    return { ...a, stageEnteredAt };
  });
}

/** Timeline for one application, newest first. */
export async function getActivitiesForApplication(gigId: string): Promise<Activity[]> {
  return db
    .select()
    .from(activities)
    .where(eq(activities.gigId, gigId))
    .orderBy(desc(activities.occurredAt))
    .all();
}

export interface RecentActivity extends Activity {
  client: string;
  gigId: string;
}

export type ScoutJobWithOutcome = ScoutGig & {
  /** linked application's live status (promoted rows), else null — JOBDASH-006 §3 */
  appStatus: string | null;
};

/** Scout Inbox rows by triage status, best score first. One query shape for
 * every tab: the application join is simply null when nothing is linked. */
export async function getScoutJobs(
  status: "new" | "dismissed" | "promoted",
): Promise<ScoutJobWithOutcome[]> {
  return db
    .select({ ...getTableColumns(scoutGigs), appStatus: gigs.status })
    .from(scoutGigs)
    .leftJoin(gigs, eq(gigs.id, scoutGigs.promotedGigId))
    .where(eq(scoutGigs.status, status))
    .orderBy(desc(scoutGigs.score))
    .all();
}

/** Latest activity across the pipeline (for the Command strip). */
export async function getRecentActivities(limit = 8): Promise<RecentActivity[]> {
  return db
    .select({
      id: activities.id,
      gigId: activities.gigId,
      type: activities.type,
      title: activities.title,
      body: activities.body,
      occurredAt: activities.occurredAt,
      source: activities.source,
      client: gigs.client,
    })
    .from(activities)
    .innerJoin(gigs, eq(gigs.id, activities.gigId))
    .orderBy(desc(activities.occurredAt))
    .limit(limit)
    .all();
}

/* ==========================================================================
   JOBDASH-002 P4 — email-sync review queries.
   ========================================================================== */

export interface PendingProposal {
  proposal: Proposal;
  email: {
    sender: string;
    subject: string | null;
    snippet: string | null;
    receivedAt: Date;
  };
  /** client of the matched application, when the proposal targets one */
  client: string | null;
}

/** Pending proposals with their source email, newest email first. */
export async function getPendingProposals(): Promise<PendingProposal[]> {
  const rows = await db
    .select({
      proposal: proposals,
      email: {
        sender: emailEvents.sender,
        subject: emailEvents.subject,
        snippet: emailEvents.snippet,
        receivedAt: emailEvents.receivedAt,
      },
      client: gigs.client,
    })
    .from(proposals)
    .innerJoin(emailEvents, eq(proposals.sourceEmailEventId, emailEvents.id))
    .leftJoin(gigs, eq(gigs.id, proposals.gigId))
    .where(eq(proposals.status, "pending"))
    .orderBy(desc(emailEvents.receivedAt))
    .all();
  return rows;
}

export interface SyncStatus {
  lastRunAt: Date | null;
  stats: Record<string, number> | null;
  pending: number;
  resolvedToday: number;
}

/** Sync-state card data (Command Center + /inbox-sync header). */
export async function getSyncStatus(): Promise<SyncStatus> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [state, pendingRow, resolvedRow] = await Promise.all([
    db.select().from(syncState).where(eq(syncState.id, "gmail")).get(),
    db.select({ n: count() }).from(proposals).where(eq(proposals.status, "pending")).get(),
    db
      .select({ n: count() })
      .from(proposals)
      .where(and(ne(proposals.status, "pending"), gte(proposals.resolvedAt, startOfDay)))
      .get(),
  ]);

  return {
    lastRunAt: state?.lastRunAt ?? null,
    stats: (state?.stats as Record<string, number> | null) ?? null,
    pending: scalar(pendingRow),
    resolvedToday: scalar(resolvedRow),
  };
}
