/**
 * What a saved profile change does to the database, so cards, Discover and
 * filters agree with the new settings at once:
 *  - new cut-offs re-derive `gigs.fit_band` for every gig with a score;
 *  - new weights, skills, off-lane words or rate floors re-score every open
 *    (`status = 'new'`) scouted brief from its cached `brief_text`.
 * Both doors call `applyProfileToDb` first and `writeProfile` after it, so a
 * failed database step leaves the file untouched and the next save retries.
 */

import type { Client } from "@libsql/client";
import { scoreBrief, type BudgetFlag, type FitCutoffs } from "./fit";
import { DEFAULT_PROFILE, mergedSkills, type ProfileV2 } from "./profile-shape";

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}
const same = (a: unknown, b: unknown): boolean => stable(a) === stable(b);

/**
 * Which side effects a profile change needs. With no previous profile (first
 * save) the comparison runs against the defaults, because an existing database
 * was scored and banded with them.
 */
export function fitChanged(prev: ProfileV2 | null, next: ProfileV2): { rescore: boolean; reband: boolean } {
  const base = prev ?? DEFAULT_PROFILE;
  const rescore =
    !same(base.fit.weights, next.fit.weights) ||
    !same(mergedSkills(base), mergedSkills(next)) ||
    !same(base.offLane, next.offLane) ||
    !same(base.budgetFloor, next.budgetFloor) ||
    !same(base.budgetBelow, next.budgetBelow);
  const reband = !same(base.fit.cutoffs, next.fit.cutoffs);
  return { rescore, reband };
}

/** Re-derive the stored band of every gig that has a score. Returns rows touched. */
export async function rebandGigs(client: Client, cutoffs: FitCutoffs): Promise<number> {
  const r = await client.execute({
    sql: `UPDATE gigs SET fit_band = CASE WHEN fit_score >= ? THEN 'strong' WHEN fit_score >= ? THEN 'stretch' ELSE 'skip' END
          WHERE fit_score IS NOT NULL`,
    args: [cutoffs.strong, cutoffs.stretch],
  });
  return r.rowsAffected;
}

const BIDS_RE = /(\d+) bids so far/;

/** Re-score every open scouted brief with the profile's skills, off-lane words and weights. */
export async function rescoreScoutGigs(client: Client, profile: ProfileV2): Promise<number> {
  const scoring = { skills: mergedSkills(profile), offLane: profile.offLane, weights: profile.fit.weights };
  const open = await client.execute(
    "SELECT id, platform, title, brief_text, budget_flag, reason FROM scout_gigs WHERE status = 'new' AND brief_text IS NOT NULL",
  );
  let updated = 0;
  for (const row of open.rows) {
    const flag = row.budget_flag;
    // "above" (imported scraper gigs) is at or above the floor: in budget.
    const budgetFlag: BudgetFlag = flag === "in_range" || flag === "above" ? "in_range" : flag === "below" ? "below" : "unknown";
    const bidsMatch = BIDS_RE.exec(String(row.reason ?? ""));
    const s = scoreBrief(
      { title: String(row.title ?? ""), text: String(row.brief_text ?? ""), budgetFlag, bids: bidsMatch ? Number(bidsMatch[1]) : null },
      scoring,
    );
    const reason = row.platform === "freelancer" ? `Live on Freelancer.com · ${s.reason}` : s.reason;
    await client.execute({ sql: "UPDATE scout_gigs SET score = ?, reason = ? WHERE id = ?", args: [s.total, reason, String(row.id)] });
    updated += 1;
  }
  return updated;
}

/** `full` re-bands and re-scores regardless of what changed (the previous profile could not be read). */
export async function applyProfileToDb(
  client: Client,
  prev: ProfileV2 | null,
  next: ProfileV2,
  opts: { full?: boolean } = {},
): Promise<{ rebanded: number; rescored: number }> {
  const { rescore, reband } = opts.full ? { rescore: true, reband: true } : fitChanged(prev, next);
  const rebanded = reband ? await rebandGigs(client, next.fit.cutoffs) : 0;
  const rescored = rescore ? await rescoreScoutGigs(client, next) : 0;
  return { rebanded, rescored };
}
