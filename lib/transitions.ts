import { CLOSED_STATUSES, type Status } from "./constants";
import type { Gig } from "./db/schema";

/** Pure §3b transition logic — no server imports, unit-tested directly. */

const SENT_STATUSES = ["proposal_sent", "in_discussion", "won", "in_progress", "delivered", "paid"];
const RESPONSE_STATUSES = ["in_discussion", "won", "in_progress", "delivered", "paid"];
const WON_STATUSES = ["won", "in_progress", "delivered", "paid"];
/** Default §6 loss bucket when a card is closed without an explicit reason. */
const DEFAULT_CLOSED_REASON: Record<string, string> = {
  lost: "chose_other",
  withdrawn: "withdrawn",
  ghosted: "ghosted",
};

/**
 * Datetime side-effects of entering `toStatus`, given the existing row.
 * - first time it becomes a really-sent proposal → stamp proposalSentAt
 * - first genuine forward client reply (in_discussion+) → stamp firstResponseAt
 * - won / delivered / paid → stamp wonAt / deliveredAt / paidAt (first time)
 * - entering a closed state → record reason + closedAt (preserve an earlier close)
 * - leaving a closed state → clear reason + closedAt
 */
export function transitionPatch(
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
