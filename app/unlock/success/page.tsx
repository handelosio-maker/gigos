import Link from "next/link";
import { notFound } from "next/navigation";
import { PLAN_NAME } from "@/lib/pro";
import { isService } from "@/lib/role";
import { issueForSession } from "@/lib/service/checkout";
import { stripeGateway } from "@/lib/service/gateway";
import { keysStore } from "@/lib/service/store";

export const metadata = { title: `Your ${PLAN_NAME} key · GigOS`, robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** After checkout: issue the key if the webhook has not yet, and show it once. */
export default async function UnlockSuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  if (!isService()) notFound();
  const { session_id: sessionId } = await searchParams;
  const gateway = stripeGateway();

  let key: string | null = null;
  let problem: string | null = null;
  if (!gateway || !sessionId) {
    problem = "We couldn't find that checkout.";
  } else {
    try {
      const info = await gateway.retrieveCheckoutSession(sessionId);
      if (!info) problem = "We couldn't find that checkout, or it has not been paid yet.";
      else key = (await issueForSession(info, keysStore(), gateway)).key;
    } catch (err) {
      console.error("[gigos service] success:", err instanceof Error ? err.message : err);
      problem = "Something went wrong issuing your key. Reply to your Stripe receipt and we will sort it out.";
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Thank you</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          {key ? `Your ${PLAN_NAME} key` : "Hmm."}
        </h1>
      </header>
      {key ? (
        <>
          <p className="text-[13.5px] text-ink-2">Copy it now. This link shows it again if you need it; nobody else should have the link.</p>
          <code data-key className="block select-all rounded-xl border border-hairline bg-card px-4 py-3 font-mono text-[15px]">
            {key}
          </code>
          <div className="space-y-2 text-[13.5px] text-ink-2">
            <p className="font-semibold text-foreground">Two ways to use it</p>
            <p>
              In the terminal, in your GigOS folder:{" "}
              <code className="rounded bg-black/[0.04] px-1.5 py-0.5 font-mono text-[12.5px]">npm run setup -- --key {key}</code>
            </p>
            <p>
              Or in the app: Setup → Key, paste it, Save. GigOS checks it about once a day and never sends anything else here.
            </p>
          </div>
        </>
      ) : (
        <p data-problem className="rounded-xl border border-hairline bg-card px-4 py-3 text-[13.5px] text-ink-2">
          {problem}
        </p>
      )}
      <p className="text-[12.5px] text-ink-3">
        <Link href="/unlock" className="underline underline-offset-2 hover:text-foreground">
          Back
        </Link>
      </p>
    </section>
  );
}
