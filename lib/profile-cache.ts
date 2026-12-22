/**
 * "Does the profile have a lane?" for the request proxy, at the cost of one
 * `stat` per page request: the file is re-read only when its mtime or size
 * changes. A missing or unreadable profile counts as no lane.
 */

import { statSync } from "node:fs";
import { profileFile, readProfileSafe } from "./profile";

let cached: { file: string; stamp: string; hasLane: boolean } | null = null;

export function hasLaneCached(file: string = profileFile()): boolean {
  let stamp: string;
  try {
    const st = statSync(file);
    stamp = `${st.mtimeMs}:${st.size}`;
  } catch {
    return false;
  }
  if (cached && cached.file === file && cached.stamp === stamp) return cached.hasLane;
  const hasLane = readProfileSafe(file).profile.lanes.length > 0;
  cached = { file, stamp, hasLane };
  return hasLane;
}
