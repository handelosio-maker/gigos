/**
 * The webhook's state machine, pure over the store and the gateway so replay
 * and out-of-order delivery are unit-tested.
 *
 * Stripe guarantees neither order nor single delivery. Two defences: the
 * store never leaves `canceled`, and for subscription and invoice events the
 * live subscription (when the gateway can fetch it) wins over the event's
 * snapshot. A Stripe lookup that fails is thrown, so the route answers 500
 * and Stripe retries.
 */

import { issueForSession } from "./checkout";
import { stripeStatusToKeyStatus, type KeysStore } from "./keys";
import { currentPeriodEnd, type StripeEventLike, type StripeGateway } from "./stripe";

export interface Applied {
  handled: boolean;
  action: string;
}

const idOf = (v: unknown): string | null =>
  typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" ? (v as { id: string }).id : null;

/** Invoices moved the subscription under `parent.subscription_details` in 2025; older shapes keep it on top. */
function invoiceSubscriptionId(invoice: Record<string, unknown>): string | null {
  const parent = invoice.parent as { subscription_details?: { subscription?: unknown } } | undefined;
  return idOf(invoice.subscription) ?? idOf(parent?.subscription_details?.subscription);
}

async function mirror(id: string, fromEvent: { status: string | null; renewsAt: Date | null | undefined }, store: KeysStore, gateway: StripeGateway) {
  const live = await gateway.retrieveSubscription(id);
  const status = live ? stripeStatusToKeyStatus(live.status) : fromEvent.status ? stripeStatusToKeyStatus(fromEvent.status) : null;
  if (!status) return null;
  const renewsAt = live ? live.renewsAt : fromEvent.renewsAt;
  return store.setStatus(id, status, renewsAt);
}

export async function applyEvent(event: StripeEventLike, store: KeysStore, gateway: StripeGateway): Promise<Applied> {
  const object = event.data.object;
  switch (event.type) {
    // A delayed payment method (SEPA debit) completes the session unpaid and pays later: the second event issues the key.
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const sessionId = idOf(object.id);
      const info = sessionId ? await gateway.retrieveCheckoutSession(sessionId) : null;
      if (!info) return { handled: true, action: "ignored" };
      await issueForSession(info, store, gateway);
      return { handled: true, action: "issued" };
    }
    case "customer.subscription.updated": {
      const id = idOf(object.id);
      if (!id) return { handled: true, action: "ignored" };
      const end = currentPeriodEnd(object);
      const row = await mirror(id, { status: typeof object.status === "string" ? object.status : null, renewsAt: end ? new Date(end * 1000) : undefined }, store, gateway);
      return { handled: true, action: row ? `status:${row.status}` : "ignored" };
    }
    case "customer.subscription.deleted": {
      const id = idOf(object.id);
      const row = id ? await store.setStatus(id, "canceled") : null;
      return { handled: true, action: row ? "canceled" : "ignored" };
    }
    case "invoice.payment_failed": {
      const id = invoiceSubscriptionId(object);
      if (!id) return { handled: true, action: "ignored" };
      const row = await mirror(id, { status: "past_due", renewsAt: undefined }, store, gateway);
      return { handled: true, action: row ? (row.status === "canceled" ? "ignored" : row.status) : "ignored" };
    }
    default:
      return { handled: false, action: "ignored" };
  }
}
