/**
 * A paid checkout becomes a key, exactly once per subscription, and the key
 * is written into the subscription's Stripe metadata so Pranav can find it.
 * Called by the webhook and by the success page (whichever comes first).
 *
 * The metadata write is a convenience: it never decides whether the buyer
 * gets their key, and it is skipped for a subscription that already ended.
 */

import { stripeStatusToKeyStatus, type KeysStore, type LicenseKey } from "./keys";
import type { CheckoutInfo, StripeGateway } from "./stripe";

export async function issueForSession(info: CheckoutInfo, store: KeysStore, gateway: StripeGateway): Promise<LicenseKey> {
  const status = stripeStatusToKeyStatus(info.subscriptionStatus);
  const row = await store.issue({
    email: info.email,
    company: info.company,
    vatId: info.vatId,
    stripeCustomerId: info.customerId,
    stripeSubscriptionId: info.subscriptionId,
    renewsAt: info.renewsAt,
    status,
  });
  if (status !== "canceled") {
    try {
      await gateway.setSubscriptionKey(info.subscriptionId, row.key);
    } catch (err) {
      console.error(`[gigos service] could not write the key into subscription ${info.subscriptionId} metadata:`, err instanceof Error ? err.message : err);
    }
  }
  return row;
}
