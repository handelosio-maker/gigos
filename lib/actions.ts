"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "./db";
import { activities, gigs, scoutGigs, type Gig } from "./db/schema";
import { CLOSED_STATUSES, deriveFitBand, statusMeta, type Status } from "./constants";
import type { GigInput } from "./types";

const SENT_STATUSES = ["proposal_sent", "in_discussion", "won", "in_progress", "delivered", "paid"];
const RESPONSE_STATUSES = ["in_discussion", "won", "in_progress", "delivered", "paid"];
const WON_STATUSES = ["won", "in_progress", "delivered", "paid"];
/** Default §6 loss bucket when a card is closed without an explicit reason. */
const DEFAULT_CLOSED_REASON: Record<string, string> = {
  lost: "chose_other",
  withdrawn: "withdrawn",
  ghosted: "ghosted",
};

function revalidateAll() {
  // Invalidate the triage page specifically to ensure scout job list updates
  revalidatePath("/triage", "page");
  // Also invalidate the layout for any other pages that might depend on this data
  revalidatePath("/", "layout");
}

/**
 * Datetime side-effects of entering `toStatus`, given the existing row.
 * - first time it becomes a really-sent proposal → stamp proposalSentAt
 * - first genuine forward client reply (in_discussion+) → stamp firstResponseAt
 * - won / delivered / paid → stamp wonAt / deliveredAt / paidAt (first time)
 * - entering a closed state → record reason + closedAt (preserve an earlier close)
 * - leaving a closed state → clear reason + closedAt
 */
function transitionPatch(
  toStatus: string,
  existing?: Pick<
    Gig,
    "proposalSentAt" | "firstResponseAt" | "wonAt" | "deliveredAt" | "paidAt" | "closedAt" | "closedReason"
  > | null,
) {
  const now = new Date();
  const patch: Partial<Gig> = {};
  if (SENT_STATUSES.includes(toStatus) && !existing?.proposalSentAt) patch.proposalSentAt = now;
  if (RESPONSE_STATUSES.includes(toStatus) && !existing?.firstResponseAt)
    patch.firstResponseAt = now;
  if (WON_STATUSES.includes(toStatus) && !existing?.wonAt) patch.wonAt = now;
  if ((toStatus === "delivered" || toStatus === "paid") && !existing?.deliveredAt)
    patch.deliveredAt = now;
  if (toStatus === "paid" && !existing?.paidAt) patch.paidAt = now;
  if (CLOSED_STATUSES.includes(toStatus as Status)) {
    patch.closedReason = existing?.closedReason ?? DEFAULT_CLOSED_REASON[toStatus] ?? toStatus;
    patch.closedAt = existing?.closedAt ?? now;
  } else {
    patch.closedReason = null;
    patch.closedAt = null;
  }
  return patch;
}

async function logActivity(
  appId: string,
  type: string,
  title: string,
  source = "manual",
  body?: string,
): Promise<void> {
  await db
    .insert(activities)
    .values({
      id: randomUUID(),
      gigId: appId,
      type,
      title,
      body: body ?? null,
      occurredAt: new Date(),
      source,
    })
    .run();
}

async function getRow(id: string): Promise<Gig | undefined> {
  return db.select().from(gigs).where(eq(gigs.id, id)).get();
}

export async function createApplication(input: GigInput): Promise<{ id: string }> {
  const client = input.client?.trim();
  const gigTitle = input.gigTitle?.trim();
  if (!client || !gigTitle) throw new Error("Company and role are required.");

  const id = randomUUID();
  const now = new Date();
  const status = input.status || "to_bid";
  const patch = transitionPatch(status, null);

  await db
    .insert(gigs)
    .values({
      id,
      client,
      gigTitle,
      platform: input.platform || "scraper",
      fitScore: input.fitScore ?? null,
      fitBand: deriveFitBand(input.fitScore),
      budgetFit: input.budgetFit || "unknown",
      location: input.location || null,
      engagement: input.engagement || null,
      scope: input.scope || null,
      budget: input.budget || null,
      rateType: input.rateType || null,
      valueAmount: input.valueAmount ?? null,
      proposalUrl: input.proposalUrl || null,
      briefUrl: input.briefUrl || null,
      status,
      isProposalReady: !!input.isProposalReady,
      pitchVariant: input.pitchVariant || null,
      proposalPdfPath: input.proposalPdfPath || null,
      nextAction: input.nextAction || null,
      nextActionDue: input.nextActionDue ? new Date(input.nextActionDue) : null,
      notes: input.notes || null,
      lastActivityAt: now,
      createdAt: now,
      updatedAt: now,
      ...patch,
    })
    .run();

  await logActivity(id, "status_change", `Added to pipeline — ${statusMeta(status).label}`);

  // §8 — promotion: link the scout job and take it out of triage.
  if (input.scoutGigId) {
    await db
      .update(scoutGigs)
      .set({ status: "promoted", promotedGigId: id })
      .where(eq(scoutGigs.id, input.scoutGigId))
      .run();
    await logActivity(id, "note", "Promoted from Scout Inbox", "scraper");
  }

  revalidateAll();
  return { id };
}

/**
 * One-click apply from the Discover surface (JOBDASH-004 apply-click seam):
 * create a tracked application on the board (status `to_apply`) so the role is
 * captured the moment the user opens the posting. Returns the posting URL so the
 * caller can open it, and `reused` when the scout job is already on the board
 * (idempotent — re-applying never duplicates a card). Company/role fall back so
 * a sparse scrape can never make this throw.
 */
export async function applyToScoutJob(
  scoutGigId: string,
): Promise<{ id: string; url: string | null; reused: boolean }> {
  const job = await db.select().from(scoutGigs).where(eq(scoutGigs.id, scoutGigId)).get();
  if (!job) throw new Error("That role is no longer available.");

  if (job.status === "promoted" && job.promotedGigId) {
    return { id: job.promotedGigId, url: job.url ?? null, reused: true };
  }

  // Atomically claim the scout job before creating the application. This
  // UPDATE only succeeds if the row is still not `promoted`, so a duplicate
  // apply (double-click / repeated keypress racing this same function) can
  // never create two gigs for one scout job — the loser re-reads
  // and reuses whichever application the winner created.
  const claim = await db
    .update(scoutGigs)
    .set({ status: "promoted" })
    .where(and(eq(scoutGigs.id, scoutGigId), ne(scoutGigs.status, "promoted")))
    .run();
  if (claim.rowsAffected === 0) {
    const fresh = await db.select().from(scoutGigs).where(eq(scoutGigs.id, scoutGigId)).get();
    if (fresh?.promotedGigId) {
      return { id: fresh.promotedGigId, url: fresh.url ?? null, reused: true };
    }
    throw new Error("That role was just applied to elsewhere — refresh and try again.");
  }

  const { id } = await createApplication({
    client: job.client?.trim() || "Unknown client",
    gigTitle: job.title?.trim() || "Untitled role",
    platform: job.platform || "scraper",
    status: "to_bid",
    fitScore: job.score ?? null,
    budgetFit: job.budgetFlag || "unknown",
    proposalUrl: job.url ?? null,
    briefUrl: job.url ?? null, // kit generator's resolveJd reads this (JOBDASH-006 §2)
    notes: job.reason ?? null,
    isProposalReady: false,
    scoutGigId: job.id,
  });
  await logActivity(id, "note", "Apply clicked — posting opened", "scraper");

  return { id, url: job.url ?? null, reused: false };
}

export async function updateApplication(
  id: string,
  input: GigInput,
): Promise<{ id: string }> {
  const existing = await getRow(id);
  if (!existing) throw new Error("Gig not found.");
  const client = input.client?.trim();
  const gigTitle = input.gigTitle?.trim();
  if (!client || !gigTitle) throw new Error("Company and role are required.");

  const now = new Date();
  const status = input.status || existing.status;
  const statusChanged = status !== existing.status;
  const patch = statusChanged ? transitionPatch(status, existing) : {};

  await db
    .update(gigs)
    .set({
      client,
      gigTitle,
      platform: input.platform || existing.platform,
      fitScore: input.fitScore ?? null,
      fitBand: deriveFitBand(input.fitScore),
      budgetFit: input.budgetFit || "unknown",
      location: input.location || null,
      engagement: input.engagement || null,
      scope: input.scope || null,
      budget: input.budget || null,
      rateType: input.rateType || null,
      valueAmount: input.valueAmount ?? null,
      proposalUrl: input.proposalUrl || null,
      briefUrl: input.briefUrl || null,
      status,
      isProposalReady: !!input.isProposalReady,
      pitchVariant: input.pitchVariant || null,
      proposalPdfPath: input.proposalPdfPath || null,
      nextAction: input.nextAction || null,
      nextActionDue: input.nextActionDue ? new Date(input.nextActionDue) : null,
      notes: input.notes || null,
      lastActivityAt: now,
      updatedAt: now,
      ...patch,
    })
    .where(eq(gigs.id, id))
    .run();

  if (statusChanged) await logActivity(id, "status_change", `Moved to ${statusMeta(status).label}`);
  revalidateAll();
  return { id };
}

/** Board drag-to-move and quick status changes. */
export async function moveApplication(
  id: string,
  toStatus: string,
): Promise<{ ok: true }> {
  const existing = await getRow(id);
  if (!existing) throw new Error("Gig not found.");
  if (existing.status === toStatus) return { ok: true };

  const now = new Date();
  const patch = transitionPatch(toStatus, existing);
  await db
    .update(gigs)
    .set({ status: toStatus, lastActivityAt: now, updatedAt: now, snoozedUntil: null, ...patch })
    .where(eq(gigs.id, id))
    .run();

  await logActivity(id, "status_change", `Moved to ${statusMeta(toStatus).label}`);
  revalidateAll();
  return { ok: true };
}

export async function deleteApplication(id: string): Promise<{ ok: true }> {
  await db.delete(gigs).where(eq(gigs.id, id)).run();
  revalidateAll();
  return { ok: true };
}

/** Fields the detail page may inline-edit. */
const PATCHABLE = [
  "client",
  "gigTitle",
  "platform",
  "fitScore",
  "budgetFit",
  "location",
  "engagement",
  "scope",
  "budget",
  "rateType",
  "valueAmount",
  "proposalUrl",
  "briefUrl",
  "pitchVariant",
  "proposalPdfPath",
  "nextAction",
  "nextActionDue",
  "notes",
  "isProposalReady",
] as const;
type PatchField = (typeof PATCHABLE)[number];

export async function patchApplication(
  id: string,
  patch: Partial<Record<PatchField, string | number | boolean | null>>,
): Promise<{ ok: true }> {
  const existing = await getRow(id);
  if (!existing) throw new Error("Gig not found.");

  const set: Record<string, unknown> = { updatedAt: new Date() };
  for (const [key, raw] of Object.entries(patch)) {
    if (!(PATCHABLE as readonly string[]).includes(key)) continue;
    let value: unknown = raw === "" ? null : raw;
    if (key === "fitScore") {
      value = value == null ? null : Math.max(0, Math.min(100, Number(value)));
      set.fitBand = deriveFitBand(value as number | null);
    }
    if (key === "nextActionDue") value = value == null ? null : new Date(String(value));
    if (key === "isProposalReady") value = !!value;
    set[key] = value;
  }
  await db.update(gigs).set(set).where(eq(gigs.id, id)).run();
  revalidateAll();
  return { ok: true };
}

export async function addActivity(
  gigId: string,
  input: { type: string; title: string; body?: string },
): Promise<{ ok: true }> {
  const existing = await getRow(gigId);
  if (!existing) throw new Error("Gig not found.");
  if (!input.title?.trim()) throw new Error("A title is required.");

  await logActivity(gigId, input.type || "note", input.title.trim(), "manual", input.body?.trim() || undefined);
  await db
    .update(gigs)
    .set({ lastActivityAt: new Date(), updatedAt: new Date() })
    .where(eq(gigs.id, gigId))
    .run();
  revalidateAll();
  return { ok: true };
}

/** Action Queue: hide this application's cards until `days` from now. */
export async function snoozeApplication(id: string, days = 3): Promise<{ ok: true }> {
  const existing = await getRow(id);
  if (!existing) throw new Error("Gig not found.");
  const until = new Date(Date.now() + days * 86_400_000);
  await db
    .update(gigs)
    .set({ snoozedUntil: until, updatedAt: new Date() })
    .where(eq(gigs.id, id))
    .run();
  await logActivity(id, "reminder", `Snoozed for ${days} days`, "system");
  revalidateAll();
  return { ok: true };
}

/** Action Queue: record that a follow-up was sent (clears the overdue alert). */
export async function logFollowUp(id: string): Promise<{ ok: true }> {
  const existing = await getRow(id);
  if (!existing) throw new Error("Gig not found.");
  const now = new Date();
  await logActivity(id, "follow_up", "Follow-up sent", "manual");
  await db
    .update(gigs)
    .set({
      lastActivityAt: now,
      updatedAt: now,
      nextAction: null,
      nextActionDue: null,
      snoozedUntil: null,
    })
    .where(eq(gigs.id, id))
    .run();
  revalidateAll();
  return { ok: true };
}

/** Detail page: clear the next action once done. */
export async function completeNextAction(id: string): Promise<{ ok: true }> {
  const existing = await getRow(id);
  if (!existing) throw new Error("Gig not found.");
  const now = new Date();
  if (existing.nextAction)
    await logActivity(id, "note", `Done: ${existing.nextAction}`, "manual");
  await db
    .update(gigs)
    .set({ nextAction: null, nextActionDue: null, lastActivityAt: now, updatedAt: now })
    .where(eq(gigs.id, id))
    .run();
  revalidateAll();
  return { ok: true };
}

/** Load a row for the edit sheet (returns serializable Dates). */
export async function loadApplication(id: string): Promise<Gig | null> {
  return (await getRow(id)) ?? null;
}

/* ==========================================================================
   JOBDASH-002 P4 — proposal review actions (thin wrappers over lib/email/apply;
   §7: this is the only path from a proposal to an application mutation).
   ========================================================================== */

export async function acceptProposalAction(id: string) {
  const { acceptProposal } = await import("./email/apply");
  const result = await acceptProposal(id);
  if (!result.ok) throw new Error(result.error);
  revalidateAll();
}

export async function dismissProposalAction(id: string) {
  const { dismissProposal } = await import("./email/apply");
  const result = await dismissProposal(id);
  if (!result.ok) throw new Error(result.error);
  revalidateAll();
}
