import Link from "next/link";
import { notFound } from "next/navigation";
import { PLAN_NAME } from "@/lib/pro";
import { isService } from "@/lib/role";
import { stripeGateway } from "@/lib/service/gateway";
import type { PriceInfo } from "@/lib/service/stripe";

export const metadata = { title: `${PLAN_NAME} · GigOS` };

const money = (p: PriceInfo) =>
  new Intl.NumberFormat("en", { style: "currency", currency: p.currency.toUpperCase() }).format(p.amount / 100);

/** The checkout page: what the key buys, the price from Stripe, one button. Business use only. */
export default async function UnlockPage(props: { searchParams?: Promise<{ error?: string }> } = {}) {
  if (!isService()) notFound();
  const { error } = (await props.searchParams) ?? {};
  const gateway = stripeGateway();
  let price: PriceInfo | null = null;
  if (gateway) {
    try {
      price = await gateway.retrievePrice();
    } catch (err) {
      console.error("[gigos service] price:", err instanceof Error ? err.message : err);
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Unlock</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{PLAN_NAME}</h1>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          GigOS is a free, local skill. The key unlocks more of the one thing you run out of: gigs.
        </p>
      </header>

      <ul className="space-y-2 rounded-2xl border border-hairline bg-card px-5 py-4 text-[14px]">
        <li>· Every lane you want, not one.</li>
        <li>· Up to 50 gigs per lane per fetch, not 10.</li>
        <li>· The same local app. Your weights, floors, briefs and proposals never leave your machine; the key is checked once a day.</li>
      </ul>

      {error === "checkout" && (
        <p data-checkout-error className="rounded-xl border border-[#C2410C]/40 bg-[#C2410C]/10 px-4 py-3 text-[13.5px] text-ink-2">
          Checkout could not be started. Nothing was charged. Try again in a moment; if it keeps failing, the operator has been notified by the logs.
        </p>
      )}
      {price ? (
        <form method="post" action="/api/stripe/checkout" className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            data-action="subscribe"
            className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-[14px] font-semibold text-primary-foreground hover:bg-primary/80"
          >
            Subscribe · {money(price)} / {price.interval}
          </button>
          <span className="text-[12.5px] text-ink-3">Plus VAT where it applies · cancel any time from your Stripe receipt</span>
        </form>
      ) : (
        <p data-checkout-unavailable className="rounded-xl border border-hairline bg-card px-4 py-3 text-[13.5px] text-ink-2">
          Checkout is not available right now. Try again later.
        </p>
      )}

      <p className="text-[12.5px] text-ink-3">
        Business use only: by subscribing you confirm you act as a business or freelancer, not as a consumer. See the{" "}
        <Link href="/legal/terms" className="underline underline-offset-2 hover:text-foreground">
          terms
        </Link>{" "}
        and the{" "}
        <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-foreground">
          privacy page
        </Link>
        . Already have a key?{" "}
        <Link href="/unlock/recover" className="underline underline-offset-2 hover:text-foreground">
          Recover it
        </Link>
        .
      </p>
    </section>
  );
}
