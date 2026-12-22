/**
 * The slice of Stripe the service uses, as an interface: the real one wraps
 * the SDK (`stripe-real.ts`), the fake one serves the tests.
 */

export interface PriceInfo {
  /** Minor units (cents). */
  amount: number;
  currency: string;
  interval: "month" | "year";
  productName: string;
}

export interface CheckoutInfo {
  sessionId: string;
  email: string;
  company: string | null;
  vatId: string | null;
  customerId: string;
  subscriptionId: string;
  /** Stripe's subscription status as it reports it. */
  subscriptionStatus: string;
  renewsAt: Date | null;
}

export interface SubscriptionInfo {
  status: string;
  renewsAt: Date | null;
}

export interface StripeEventLike {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

export interface StripeGateway {
  retrievePrice(): Promise<PriceInfo>;
  /** Subscription mode, automatic tax, VAT-id collection, billing address required, terms consent, GigOS metadata. */
  createCheckoutSession(input: { successUrl: string; cancelUrl: string }): Promise<{ url: string }>;
  /** Null when the session does not exist, is not paid, or is not a GigOS Pro checkout. Throws on any other Stripe failure. */
  retrieveCheckoutSession(id: string): Promise<CheckoutInfo | null>;
  /** The subscription as Stripe has it now; null when it does not exist. Throws on any other Stripe failure. */
  retrieveSubscription(id: string): Promise<SubscriptionInfo | null>;
  /** Throws on a bad signature. */
  constructEvent(rawBody: string, signature: string): StripeEventLike;
  /** Writes the key into the subscription's metadata so it can be found in the dashboard. */
  setSubscriptionKey(subscriptionId: string, key: string): Promise<void>;
}

/** Newer API versions keep the period on the items; older ones on the subscription. */
export function currentPeriodEnd(sub: unknown): number | null {
  const s = sub as { current_period_end?: unknown; items?: { data?: { current_period_end?: unknown }[] } };
  const top = typeof s.current_period_end === "number" ? s.current_period_end : null;
  const item = s.items?.data?.[0]?.current_period_end;
  return top ?? (typeof item === "number" ? item : null);
}

/** The test double. */
export class FakeStripeGateway implements StripeGateway {
  sessions = new Map<string, CheckoutInfo>();
  /** Live subscription state, when a test wants it to differ from the event payload. */
  subscriptions = new Map<string, SubscriptionInfo>();
  metadata: Record<string, string> = {};
  price: PriceInfo = { amount: 1900, currency: "eur", interval: "month", productName: "GigOS Pro" };
  failMetadata = false;
  failRetrieve: Error | null = null;

  async retrievePrice(): Promise<PriceInfo> {
    return this.price;
  }

  async createCheckoutSession(input: { successUrl: string; cancelUrl: string }): Promise<{ url: string }> {
    return { url: input.successUrl.replace("{CHECKOUT_SESSION_ID}", "cs_fake") };
  }

  async retrieveCheckoutSession(id: string): Promise<CheckoutInfo | null> {
    if (this.failRetrieve) throw this.failRetrieve;
    return this.sessions.get(id) ?? null;
  }

  async retrieveSubscription(id: string): Promise<SubscriptionInfo | null> {
    if (this.failRetrieve) throw this.failRetrieve;
    return this.subscriptions.get(id) ?? null;
  }

  constructEvent(rawBody: string, signature: string): StripeEventLike {
    if (signature !== "fake") throw new Error("bad signature");
    return JSON.parse(rawBody) as StripeEventLike;
  }

  async setSubscriptionKey(subscriptionId: string, key: string): Promise<void> {
    if (this.failMetadata) throw new Error("metadata write failed");
    this.metadata[subscriptionId] = key;
  }
}
