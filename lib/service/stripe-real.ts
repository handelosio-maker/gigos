/**
 * The Stripe SDK behind the gateway interface (the only file that imports
 * `stripe`). Needs STRIPE_SECRET_KEY and STRIPE_PRICE_ID; the webhook also
 * needs STRIPE_WEBHOOK_SECRET.
 */

import Stripe from "stripe";
import { PLAN_NAME, type Env } from "../pro";
import type { CheckoutInfo, PriceInfo, StripeEventLike, StripeGateway } from "./stripe";

export function realStripe(env: Env = process.env): StripeGateway | null {
  const secret = env.STRIPE_SECRET_KEY;
  const priceId = env.STRIPE_PRICE_ID;
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !priceId) return null;
  const stripe = new Stripe(secret);

  return {
    async retrievePrice(): Promise<PriceInfo> {
      const price = await stripe.prices.retrieve(priceId, { expand: ["product"] });
      const product = price.product as Stripe.Product | Stripe.DeletedProduct | string;
      const productName = typeof product === "object" && "name" in product ? product.name : PLAN_NAME;
      return {
        amount: price.unit_amount ?? 0,
        currency: price.currency,
        interval: price.recurring?.interval === "year" ? "year" : "month",
        productName,
      };
    },

    async createCheckoutSession({ successUrl, cancelUrl }): Promise<{ url: string }> {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        line_items: [{ price: priceId, quantity: 1 }],
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
        billing_address_collection: "required",
        // Records the buyer's agreement to the terms (business use only) on the session.
        // Needs the Terms of Service URL set under Stripe → Settings → Public details.
        consent_collection: { terms_of_service: "required" },
        allow_promotion_codes: true,
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned no checkout URL");
      return { url: session.url };
    },

    async retrieveCheckoutSession(id: string): Promise<CheckoutInfo | null> {
      let session: Stripe.Checkout.Session;
      try {
        session = await stripe.checkout.sessions.retrieve(id, { expand: ["subscription", "customer"] });
      } catch {
        return null;
      }
      if (session.payment_status !== "paid" && session.status !== "complete") return null;
      const sub = session.subscription as Stripe.Subscription | null;
      const customer = session.customer;
      const customerId = typeof customer === "string" ? customer : customer?.id;
      if (!sub || typeof sub !== "object" || !customerId) return null;
      const details = session.customer_details;
      const periodEnd = currentPeriodEnd(sub);
      return {
        sessionId: session.id,
        email: details?.email ?? "",
        company: details?.name ?? null,
        vatId: details?.tax_ids?.[0]?.value ?? null,
        customerId,
        subscriptionId: sub.id,
        subscriptionStatus: sub.status,
        renewsAt: periodEnd ? new Date(periodEnd * 1000) : null,
      };
    },

    constructEvent(rawBody: string, signature: string): StripeEventLike {
      if (!webhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
      return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret) as unknown as StripeEventLike;
    },

    async setSubscriptionKey(subscriptionId: string, key: string): Promise<void> {
      await stripe.subscriptions.update(subscriptionId, { metadata: { gigos_key: key } });
    },
  };
}

/** Newer API versions keep the period on the items; older ones on the subscription. */
export function currentPeriodEnd(sub: unknown): number | null {
  const s = sub as { current_period_end?: unknown; items?: { data?: { current_period_end?: unknown }[] } };
  const top = typeof s.current_period_end === "number" ? s.current_period_end : null;
  const item = s.items?.data?.[0]?.current_period_end;
  return top ?? (typeof item === "number" ? item : null);
}
