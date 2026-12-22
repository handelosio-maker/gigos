import { NextRequest } from "next/server";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as licenseGet } from "../../app/api/license/key/route";
import { POST as checkoutPost } from "../../app/api/stripe/checkout/route";
import { POST as webhookPost } from "../../app/api/stripe/webhook/route";
import ImpressumPage from "../../app/legal/impressum/page";
import PrivacyPage from "../../app/legal/privacy/page";
import TermsPage from "../../app/legal/terms/page";
import UnlockPage from "../../app/unlock/page";
import RecoverPage from "../../app/unlock/recover/page";
import SuccessPage from "../../app/unlock/success/page";
import RootLayout from "../../app/layout";
import { proxy } from "../../proxy";
import { ServiceDocument } from "../../components/service-document";
import { MemoryKeysStore } from "../service/keys";
import { FakeStripeGateway } from "../service/stripe";

vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "a" }), Geist_Mono: () => ({ variable: "b" }) }));
vi.mock("../../app/globals.css", () => ({}));
vi.mock("@/components/app-document", () => ({ AppDocument: () => null }));

const g = globalThis as unknown as { __gigosStripe?: unknown; __gigosKeysStore?: unknown };
let store: MemoryKeysStore;
let gw: FakeStripeGateway;
beforeEach(() => {
  store = new MemoryKeysStore();
  gw = new FakeStripeGateway();
  gw.sessions.set("cs_1", { sessionId: "cs_1", email: "a@b.c", company: null, vatId: null, customerId: "cus_1", subscriptionId: "sub_1", subscriptionStatus: "active", renewsAt: null });
  g.__gigosKeysStore = store;
  g.__gigosStripe = gw;
  vi.stubEnv("GIGOS_ROLE", "service");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://svc.example/");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
  for (const k of ["BASIC_AUTH_USER", "BASIC_AUTH_PASS"]) vi.stubEnv(k, "");
});
afterEach(() => {
  delete g.__gigosKeysStore;
  delete g.__gigosStripe;
  vi.unstubAllEnvs();
});

const hook = (sig: string) =>
  new Request("http://svc/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": sig }, body: JSON.stringify({ id: "e", type: "checkout.session.completed", data: { object: { id: "cs_1" } } }) });
const checkout = () => checkoutPost(new Request("http://svc/api/stripe/checkout", { method: "POST" }));
const html = async (el: Promise<ReactElement> | ReactElement) => renderToStaticMarkup(await el);
const sp = (session_id?: string) => ({ searchParams: Promise.resolve({ session_id }) });

describe("service routes", () => {
  it("404 on an app install", async () => {
    vi.stubEnv("GIGOS_ROLE", "");
    expect((await licenseGet(new Request("http://svc/x"))).status).toBe(404);
    expect((await checkout()).status).toBe(404);
    expect((await webhookPost(hook("fake"))).status).toBe(404);
    await expect(UnlockPage()).rejects.toThrow();
    await expect(SuccessPage(sp("cs_1"))).rejects.toThrow();
    await expect(RecoverPage(sp("cs_1"))).rejects.toThrow();
    for (const Page of [ImpressumPage, PrivacyPage, TermsPage]) expect(() => Page()).toThrow();
  });
  it("webhook rejects a bad signature, issues a key, and the license route knows it", async () => {
    expect((await webhookPost(hook("nope"))).status).toBe(400);
    expect(await store.bySubscription("sub_1")).toBeNull();
    expect(await (await webhookPost(hook("fake"))).json()).toEqual({ received: true, handled: true, action: "issued" });
    const { key } = (await store.bySubscription("sub_1"))!;
    const res = await licenseGet(new Request("http://svc/x", { headers: { authorization: `Bearer ${key}` } }));
    expect(res.status).toBe(200);
  });
  it("checkout redirects 303 with a clean success URL; back to /unlock with an error when unconfigured", async () => {
    const res = await checkout();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://svc.example/unlock/success?session_id=cs_fake");
    g.__gigosStripe = null;
    const failed = await checkout();
    expect(failed.status).toBe(303);
    expect(failed.headers.get("location")).toBe("https://svc.example/unlock?error=checkout");
    expect((await webhookPost(hook("fake"))).status).toBe(503);
    g.__gigosStripe = gw;
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    expect((await webhookPost(hook("fake"))).status).toBe(503);
  });
  it("license route is 503 without a database URL", async () => {
    delete g.__gigosKeysStore;
    vi.stubEnv("SERVICE_DATABASE_URL", "");
    expect((await licenseGet(new Request("http://svc/x"))).status).toBe(503);
  });
});

describe("service pages", () => {
  it("unlock shows the price, or says checkout is unavailable", async () => {
    expect(await html(UnlockPage())).toContain("€19.00");
    g.__gigosStripe = null;
    expect(await html(UnlockPage())).toContain("data-checkout-unavailable");
  });
  it("success issues and shows the key, recover shows it again, unknown sessions show a problem", async () => {
    expect(await html(SuccessPage(sp("cs_x")))).toContain("data-problem");
    const first = await html(SuccessPage(sp("cs_1")));
    const { key } = (await store.bySubscription("sub_1"))!;
    expect(first).toContain(key);
    expect(await html(RecoverPage(sp("cs_1")))).toContain(key);
    expect(await html(RecoverPage(sp()))).not.toContain("data-key");
  });
  it("legal pages render with no placeholder left", async () => {
    for (const Page of [ImpressumPage, PrivacyPage, TermsPage]) {
      const out = await html(Page());
      expect(out).not.toContain("{{");
      expect(out).toContain("(to be filled)");
    }
  });
  it("root layout picks the service document under the service role", async () => {
    const tree = (await RootLayout({ children: createElement("p") })) as ReactElement<{ children: ReactElement<{ children: ReactElement }> }>;
    expect(tree.props.children.props.children.type).toBe(ServiceDocument);
  });
});

describe("proxy under the service role", () => {
  const get = (p: string) => proxy(new NextRequest(`http://svc${p}`)).headers.get("location");
  it("redirects app pages and serves its own", () => {
    expect(get("/triage")).toBe("http://svc/unlock");
    expect(get("/unlock")).toBeNull();
  });
  it("redirects app dynamic routes whose last segment has a dot", () => {
    expect(get("/api/pitch/1/proposal.pdf")).toBe("http://svc/unlock");
  });
});
