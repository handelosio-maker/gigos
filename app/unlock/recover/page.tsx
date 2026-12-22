import Link from "next/link";
import { notFound } from "next/navigation";
import { PLAN_NAME } from "@/lib/pro";
import { isService } from "@/lib/role";
import { stripeGateway } from "@/lib/service/gateway";
import { keysStore } from "@/lib/service/store";

export const metadata = { title: `Recover your ${PLAN_NAME} key · GigOS`, robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** Re-shows a key for a known checkout session; otherwise points at the Stripe receipt. */
export default async function UnlockRecoverPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  if (!isService()) notFound();
  const { session_id: sessionId } = await searchParams;
  const gateway = stripeGateway();

  let key: string | null = null;
  let note: string | null = null;
  if (sessionId && gateway) {
    try {
      const info = await gateway.retrieveCheckoutSession(sessionId);
      const row = info ? await keysStore().bySubscription(info.subscriptionId) : null;
      if (row) key = row.key;
      else if (info) note = "That checkout is paid but has no key yet: open its success page (/unlock/success with the same session_id) and the key is issued there.";
      else note = "We couldn't find a key for that checkout.";
    } catch (err) {
      console.error("[gigos service] recover:", err instanceof Error ? err.message : err);
      note = "We couldn't look that up right now.";
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Recover</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Your {PLAN_NAME} key</h1>
      </header>
      {key ? (
        <code data-key className="block select-all rounded-xl border border-hairline bg-card px-4 py-3 font-mono text-[15px]">
          {key}
        </code>
      ) : (
        <div className="space-y-3 text-[13.5px] text-ink-2">
          {note && <p data-problem>{note}</p>}
          <p>
            The link in your browser history after checkout (it ends in <code className="font-mono text-[12.5px]">session_id=…</code>)
            shows your key again. Lost it? Reply to your Stripe receipt and name the email you paid with; the key is on your subscription.
          </p>
        </div>
      )}
      <p className="text-[12.5px] text-ink-3">
        <Link href="/unlock" className="underline underline-offset-2 hover:text-foreground">
          Back
        </Link>
      </p>
    </section>
  );
}
