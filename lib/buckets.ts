/**
 * Gig-type buckets built from the user's own lanes. Reco's lane share and
 * Insights' "where do I win" table group by these; the last bucket is always
 * "Other". A lane matches a title when any of its trends, its directory query
 * or (for a lane without trends, such as an upgraded v1 profile) its top
 * skills appear in the title, literally and at the start of a word.
 */

import type { ProfileV2 } from "./profile";

export interface GigBucket {
  key: string;
  label: string;
  match: RegExp;
}

export const OTHER_BUCKET = { key: "other", label: "Other" } as const;

/** Matches no string at all (an empty-string match would be a false hit). */
const NEVER = /(?!)/;

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function gigBucketsFor(p: ProfileV2): GigBucket[] {
  const buckets: GigBucket[] = p.lanes.map((lane) => {
    const terms = new Set<string>();
    for (const t of lane.trends) if (t.trim()) terms.add(t.trim().toLowerCase());
    if (lane.query.trim()) terms.add(lane.query.trim().toLowerCase());
    if (lane.trends.length === 0) {
      Object.entries(lane.skills)
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, 8)
        .forEach(([k]) => terms.add(k.toLowerCase()));
    }
    // Start-of-word, like matchesKeyword: "ai" must not hit "Email" or "Maintain".
    const match = terms.size
      ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${[...terms].map(escapeRegExp).join("|")})`, "iu")
      : NEVER;
    return { key: lane.id, label: lane.label, match };
  });
  buckets.push({ ...OTHER_BUCKET, match: NEVER });
  return buckets;
}

/** The first lane whose terms appear in the title, else Other. */
export function bucketOf(title: string, buckets: GigBucket[]): { key: string; label: string } {
  for (const b of buckets) {
    if (b.key !== OTHER_BUCKET.key && b.match.test(title)) return { key: b.key, label: b.label };
  }
  return { ...OTHER_BUCKET };
}
