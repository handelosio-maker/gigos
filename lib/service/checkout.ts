/**
 * A paid checkout becomes a key, exactly once per subscription, and the key
 * is written into the subscription's Stripe metadata so Pranav can find it.
 * Called by the webhook and by the success page (whichever comes first).
 */

import { stripeStatusToKeyStatus, type KeysStore, type LicenseKey } from "./keys";
import type { CheckoutInfo, StripeGateway } from "./stripe";

export async function issueForSession(info: CheckoutInfo, store: KeysStore, gateway: StripeGateway): Promise<LicenseKey> {
  const row = await store.issue({
    email: info.email,
    company: info.company,
    vatId: info.vatId,
    stripeCustomerId: info.customerId,
    stripeSubscriptionId: info.subscriptionId,
    renewsAt: info.renewsAt,
    status: stripeStatusToKeyStatus(info.subscriptionStatus),
  });
  await gateway.setSubscriptionKey(info.subscriptionId, row.key);
  return row;
}
