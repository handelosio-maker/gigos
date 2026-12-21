/**
 * What a saved profile change does to the database, so cards, Discover and
 * filters agree with the new settings at once:
 *  - new cut-offs re-derive `gigs.fit_band` for every gig with a score;
 *  - new weights, skills, off-lane words or rate floors re-score every open
 *    (`status = 'new'`) scouted brief from its cached `brief_text`.
 * Both doors call `applyProfileToDb` right after `writeProfile`.
 */

import type { Client } from "@libsql/client";
import { scoreBrief, type BudgetFlag, type FitCutoffs } from "./fit";
import { mergedSkills, type ProfileV2 } from "./profile";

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

/** Which side effects a profile change needs. `prev` null (first save) needs none. */
export function fitChanged(prev: ProfileV2 | null, next: ProfileV2): { rescore: boolean; reband: boolean } {
  if (!prev) return { rescore: false, reband: false };
  const rescore =
    !same(prev.fit.weights, next.fit.weights) ||
    !same(mergedSkills(prev), mergedSkills(next)) ||
    !same(prev.offLane, next.offLane) ||
    !same(prev.budgetFloor, next.budgetFloor) ||
    !same(prev.budgetBelow, next.budgetBelow);
  const reband = !same(prev.fit.cutoffs, next.fit.cutoffs);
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
    const budgetFlag: BudgetFlag = flag === "in_range" || flag === "below" ? flag : "unknown";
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

export async function applyProfileToDb(
  client: Client,
  prev: ProfileV2 | null,
  next: ProfileV2,
): Promise<{ rebanded: number; rescored: number }> {
  const { rescore, reband } = fitChanged(prev, next);
  const rebanded = reband ? await rebandGigs(client, next.fit.cutoffs) : 0;
  const rescored = rescore ? await rescoreScoutGigs(client, next) : 0;
  return { rebanded, rescored };
}
