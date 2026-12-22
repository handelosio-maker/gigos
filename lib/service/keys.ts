/**
 * The keys the license service sells and checks, behind one interface so the
 * handlers are tested against an in-memory store and run against Postgres.
 *
 * `canceled` is terminal: Stripe delivers events in no guaranteed order, so a
 * late "active" must never revive a key once its subscription ended.
 */

import { newKey } from "./key-format";

export type KeyStatus = "active" | "past_due" | "canceled";

export interface LicenseKey {
  key: string;
  email: string;
  company: string | null;
  vatId: string | null;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  status: KeyStatus;
  renewsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IssueInput {
  email: string;
  company?: string | null;
  vatId?: string | null;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  renewsAt?: Date | null;
  status?: KeyStatus;
}

export interface KeysStore {
  byKey(key: string): Promise<LicenseKey | null>;
  bySubscription(subscriptionId: string): Promise<LicenseKey | null>;
  /** Idempotent: an existing row for the subscription is returned unchanged. */
  issue(input: IssueInput, key?: string): Promise<LicenseKey>;
  /** Mirrors a status; a canceled row stays canceled whatever arrives later. */
  setStatus(subscriptionId: string, status: KeyStatus, renewsAt?: Date | null): Promise<LicenseKey | null>;
  /** Deletes rows canceled before `before` (the privacy page's retention). Returns how many. */
  purgeCanceledBefore(before: Date): Promise<number>;
}

/** Stripe's subscription statuses collapse onto the three the service keeps. Only ended subscriptions are "canceled". */
export function stripeStatusToKeyStatus(status: string): KeyStatus {
  switch (status) {
    case "trialing":
    case "active":
      return "active";
    case "past_due":
    case "unpaid":
    case "incomplete":
    case "paused":
      return "past_due";
    default:
      return "canceled";
  }
}

export function keyFromIssue(input: IssueInput, key: string, now: Date): LicenseKey {
  return {
    key,
    email: input.email,
    company: input.company ?? null,
    vatId: input.vatId ?? null,
    stripeCustomerId: input.stripeCustomerId,
    stripeSubscriptionId: input.stripeSubscriptionId,
    status: input.status ?? "active",
    renewsAt: input.renewsAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

/** The test double: the same contract, no database. */
export class MemoryKeysStore implements KeysStore {
  private rows: LicenseKey[];

  constructor(seed: LicenseKey[] = []) {
    this.rows = [...seed];
  }

  async byKey(key: string): Promise<LicenseKey | null> {
    return this.rows.find((r) => r.key === key) ?? null;
  }

  async bySubscription(subscriptionId: string): Promise<LicenseKey | null> {
    return this.rows.find((r) => r.stripeSubscriptionId === subscriptionId) ?? null;
  }

  async issue(input: IssueInput, key: string = newKey()): Promise<LicenseKey> {
    const existing = await this.bySubscription(input.stripeSubscriptionId);
    if (existing) return existing;
    const row = keyFromIssue(input, key, new Date());
    this.rows.push(row);
    return row;
  }

  async setStatus(subscriptionId: string, status: KeyStatus, renewsAt?: Date | null): Promise<LicenseKey | null> {
    const row = await this.bySubscription(subscriptionId);
    if (!row) return null;
    if (row.status === "canceled") return row;
    row.status = status;
    if (renewsAt !== undefined) row.renewsAt = renewsAt;
    row.updatedAt = new Date();
    return row;
  }

  async purgeCanceledBefore(before: Date): Promise<number> {
    const keep = this.rows.filter((r) => !(r.status === "canceled" && r.updatedAt < before));
    const removed = this.rows.length - keep.length;
    this.rows = keep;
    return removed;
  }
}
