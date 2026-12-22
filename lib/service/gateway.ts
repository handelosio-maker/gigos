/**
 * The service's Stripe gateway, one per process; null until Stripe is
 * configured, which the pages and routes report as "not available".
 */

import { realStripe } from "./stripe-real";
import type { StripeGateway } from "./stripe";

const globalForStripe = globalThis as unknown as { __gigosStripe?: StripeGateway | null };

export function stripeGateway(): StripeGateway | null {
  if (globalForStripe.__gigosStripe !== undefined) return globalForStripe.__gigosStripe;
  globalForStripe.__gigosStripe = realStripe(process.env);
  return globalForStripe.__gigosStripe;
}

export function siteUrl(request?: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  return request ? new URL(request.url).origin : "";
}
