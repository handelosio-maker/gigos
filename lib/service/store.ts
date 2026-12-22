/**
 * The service's keys store, one per process, built from `SERVICE_DATABASE_URL`.
 * Only the service role ever calls this; an app install never has the URL.
 */

import type { KeysStore } from "./keys";
import { pgKeysStore } from "./pg";

const globalForStore = globalThis as unknown as { __gigosKeysStore?: KeysStore };

export function keysStore(): KeysStore {
  if (globalForStore.__gigosKeysStore) return globalForStore.__gigosKeysStore;
  const url = process.env.SERVICE_DATABASE_URL;
  if (!url) throw new Error("SERVICE_DATABASE_URL is not set");
  globalForStore.__gigosKeysStore = pgKeysStore(url);
  return globalForStore.__gigosKeysStore;
}
