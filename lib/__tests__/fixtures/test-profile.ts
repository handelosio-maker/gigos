import { gigBucketsFor } from "../../buckets";
import { laneDef } from "../../lanes";
import { DEFAULT_PROFILE, laneFromPick, upsertLane } from "../../profile";

const PICKED = new Date("2026-01-01T00:00:00.000Z");

/** Two lanes — web builds and design — for the reco and rejection goldens. */
export const TEST_PROFILE = upsertLane(
  upsertLane(DEFAULT_PROFILE, laneFromPick(laneDef("web-dev")!, ["Shopify", "React", "Next.js"], PICKED)),
  laneFromPick(laneDef("design")!, ["Brand Identity", "Logo Design", "Illustration"], PICKED),
);

export const TEST_BUCKETS = gigBucketsFor(TEST_PROFILE);
