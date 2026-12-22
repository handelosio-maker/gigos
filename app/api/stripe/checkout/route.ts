import { NextResponse } from "next/server";
import { isService, notInThisRole } from "@/lib/role";
import { siteUrl, stripeGateway } from "@/lib/service/gateway";

/** POST /api/stripe/checkout — the Subscribe button: creates a Checkout Session and sends the browser to it. */
export async function POST(request: Request) {
  if (!isService()) return notInThisRole();
  const gateway = stripeGateway();
  const site = siteUrl(request);
  if (!gateway) return NextResponse.redirect(`${site}/unlock?error=checkout`, 303);
  try {
    const { url } = await gateway.createCheckoutSession({
      successUrl: `${site}/unlock/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${site}/unlock`,
    });
    return NextResponse.redirect(url, 303);
  } catch (err) {
    console.error("[gigos service] checkout:", err instanceof Error ? err.message : err);
    return NextResponse.redirect(`${site}/unlock?error=checkout`, 303);
  }
}
