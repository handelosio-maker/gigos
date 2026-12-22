import { NextResponse } from "next/server";
import { isService, notInThisRole } from "@/lib/role";
import { applyEvent } from "@/lib/service/events";
import { stripeGateway } from "@/lib/service/gateway";
import { keysStore } from "@/lib/service/store";

/** POST /api/stripe/webhook — Stripe's events: issue, mirror status, revoke. Signature verified first. */
export async function POST(request: Request) {
  if (!isService()) return notInThisRole();
  const gateway = stripeGateway();
  if (!gateway || !process.env.STRIPE_WEBHOOK_SECRET) {
    console.error("[gigos service] webhook: Stripe or STRIPE_WEBHOOK_SECRET is not configured");
    return NextResponse.json({ ok: false, error: "Webhook is not configured." }, { status: 503 });
  }
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature") ?? "";
  let event;
  try {
    event = gateway.constructEvent(rawBody, signature);
  } catch (err) {
    console.error("[gigos service] webhook signature:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, error: "Bad signature." }, { status: 400 });
  }
  try {
    const result = await applyEvent(event, keysStore(), gateway);
    return NextResponse.json({ received: true, ...result });
  } catch (err) {
    console.error("[gigos service] webhook:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, error: "Could not apply the event." }, { status: 500 });
  }
}
