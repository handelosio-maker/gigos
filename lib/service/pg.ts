/**
 * The Postgres-backed keys store (the only file that imports `postgres`).
 * Reached through `SERVICE_DATABASE_URL`; migrations live in `drizzle-service/`.
 */

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { newKey } from "./key-format";
import { keyFromIssue, type IssueInput, type KeyStatus, type KeysStore, type LicenseKey } from "./keys";
import { licenseKeys, type LicenseKeyRow } from "./schema";

const toKey = (row: LicenseKeyRow): LicenseKey => ({
  key: row.key,
  email: row.email,
  company: row.company,
  vatId: row.vatId,
  stripeCustomerId: row.stripeCustomerId,
  stripeSubscriptionId: row.stripeSubscriptionId,
  status: row.status as KeyStatus,
  renewsAt: row.renewsAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export function pgKeysStore(url: string): KeysStore {
  const sql = postgres(url, { max: 1, prepare: false });
  const db = drizzle(sql);

  const bySubscription = async (subscriptionId: string): Promise<LicenseKey | null> => {
    const [row] = await db.select().from(licenseKeys).where(eq(licenseKeys.stripeSubscriptionId, subscriptionId)).limit(1);
    return row ? toKey(row) : null;
  };

  return {
    async byKey(key) {
      const [row] = await db.select().from(licenseKeys).where(eq(licenseKeys.key, key)).limit(1);
      return row ? toKey(row) : null;
    },
    bySubscription,
    async issue(input: IssueInput, key: string = newKey()) {
      const existing = await bySubscription(input.stripeSubscriptionId);
      if (existing) return existing;
      const fresh = keyFromIssue(input, key, new Date());
      // A concurrent issue for the same subscription loses on the unique constraint and reads the winner.
      await db.insert(licenseKeys).values(fresh).onConflictDoNothing();
      return (await bySubscription(input.stripeSubscriptionId)) ?? fresh;
    },
    async setStatus(subscriptionId, status, renewsAt) {
      const [row] = await db
        .update(licenseKeys)
        .set({ status, updatedAt: new Date(), ...(renewsAt !== undefined ? { renewsAt } : {}) })
        .where(eq(licenseKeys.stripeSubscriptionId, subscriptionId))
        .returning();
      return row ? toKey(row) : null;
    },
  };
}
