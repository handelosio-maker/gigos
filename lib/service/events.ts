/**
 * The webhook's state machine, pure over the store and the gateway so replay
 * and out-of-order delivery are unit-tested.
 */

import { issueForSession } from "./checkout";
import { stripeStatusToKeyStatus, type KeysStore } from "./keys";
import { currentPeriodEnd } from "./stripe-real";
import type { StripeEventLike, StripeGateway } from "./stripe";

export interface Applied {
  handled: boolean;
  action: string;
}

const idOf = (v: unknown): string | null => (typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" ? (v as { id: string }).id : null);

export async function applyEvent(event: StripeEventLike, store: KeysStore, gateway: StripeGateway): Promise<Applied> {
  const object = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      const sessionId = idOf(object.id);
      const info = sessionId ? await gateway.retrieveCheckoutSession(sessionId) : null;
      if (!info) return { handled: true, action: "ignored" };
      await issueForSession(info, store, gateway);
      return { handled: true, action: "issued" };
    }
    case "customer.subscription.updated": {
      const id = idOf(object.id);
      const status = typeof object.status === "string" ? stripeStatusToKeyStatus(object.status) : null;
      if (!id || !status) return { handled: true, action: "ignored" };
      const end = currentPeriodEnd(object);
      const row = await store.setStatus(id, status, end ? new Date(end * 1000) : undefined);
      return { handled: true, action: row ? `status:${status}` : "ignored" };
    }
    case "customer.subscription.deleted": {
      const id = idOf(object.id);
      const row = id ? await store.setStatus(id, "canceled") : null;
      return { handled: true, action: row ? "canceled" : "ignored" };
    }
    case "invoice.payment_failed": {
      const id = idOf(object.subscription);
      const row = id ? await store.setStatus(id, "past_due") : null;
      return { handled: true, action: row ? "past_due" : "ignored" };
    }
    default:
      return { handled: false, action: "ignored" };
  }
}
