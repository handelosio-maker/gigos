/**
 * The service's one table. Keys are stored in clear: they are low-value fetch
 * credentials, and the success and recover pages must show them.
 */

import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const licenseKeys = pgTable("license_keys", {
  key: text("key").primaryKey(),
  email: text("email").notNull(),
  company: text("company"),
  vatId: text("vat_id"),
  stripeCustomerId: text("stripe_customer_id").notNull(),
  stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
  // active | past_due | canceled
  status: text("status").notNull(),
  renewsAt: timestamp("renews_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type LicenseKeyRow = typeof licenseKeys.$inferSelect;
