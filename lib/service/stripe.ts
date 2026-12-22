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

export interface StripeEventLike {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

export interface StripeGateway {
  retrievePrice(): Promise<PriceInfo>;
  /** Subscription mode, automatic tax, VAT-id collection, billing address required. */
  createCheckoutSession(input: { successUrl: string; cancelUrl: string }): Promise<{ url: string }>;
  /** Null when the session is unknown or not paid. */
  retrieveCheckoutSession(id: string): Promise<CheckoutInfo | null>;
  /** Throws on a bad signature. */
  constructEvent(rawBody: string, signature: string): StripeEventLike;
  /** Writes the key into the subscription's metadata so it can be found in the dashboard. */
  setSubscriptionKey(subscriptionId: string, key: string): Promise<void>;
}

/** The test double. */
export class FakeStripeGateway implements StripeGateway {
  sessions = new Map<string, CheckoutInfo>();
  metadata: Record<string, string> = {};
  price: PriceInfo = { amount: 1900, currency: "eur", interval: "month", productName: "GigOS Pro" };

  async retrievePrice(): Promise<PriceInfo> {
    return this.price;
  }

  async createCheckoutSession(input: { successUrl: string; cancelUrl: string }): Promise<{ url: string }> {
    return { url: input.successUrl.replace("{CHECKOUT_SESSION_ID}", "cs_fake") };
  }

  async retrieveCheckoutSession(id: string): Promise<CheckoutInfo | null> {
    return this.sessions.get(id) ?? null;
  }

  constructEvent(rawBody: string, signature: string): StripeEventLike {
    if (signature !== "fake") throw new Error("bad signature");
    return JSON.parse(rawBody) as StripeEventLike;
  }

  async setSubscriptionKey(subscriptionId: string, key: string): Promise<void> {
    this.metadata[subscriptionId] = key;
  }
}
