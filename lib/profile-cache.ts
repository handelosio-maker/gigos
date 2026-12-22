/**
 * "Does the profile have a lane?" for the request proxy, at the cost of one
 * `stat` per page request: the file is re-read only when its mtime or size
 * changes.
 *
 * Three answers, because they mean different things to the proxy: "lane"
 * (let the request through), "none" (missing, or readable with no lanes:
 * first run), "unreadable" (a typo in the file: never redirect, the Setup
 * page shows the error and the app keeps running on the defaults).
 */

import { statSync } from "node:fs";
import { profileFile, readProfileSafe } from "./profile";

export type LaneState = "lane" | "none" | "unreadable";

let cached: { file: string; stamp: string; state: LaneState } | null = null;

export function laneState(file: string = profileFile()): LaneState {
  let stamp: string;
  try {
    const st = statSync(file);
    stamp = `${st.mtimeMs}:${st.size}`;
  } catch {
    return "none";
  }
  if (cached && cached.file === file && cached.stamp === stamp) return cached.state;
  const { profile, error } = readProfileSafe(file);
  const state: LaneState = error ? "unreadable" : profile.lanes.length > 0 ? "lane" : "none";
  cached = { file, stamp, state };
  return state;
}

export function hasLaneCached(file: string = profileFile()): boolean {
  return laneState(file) === "lane";
}
