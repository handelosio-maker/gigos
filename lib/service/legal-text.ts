/**
 * The legal pages' texts and the small parser that turns their Markdown into
 * blocks for the pages. `{{OPERATOR_*}}` placeholders are filled from the
 * environment at render time.
 *
 * The texts were drafted by the legal-compliance agent on 2026-12-22 from the
 * facts of this service (B2B only, Stripe, no gig data on the server). They
 * are drafts for the operator's review, not legal advice; each page says so.
 */

export type LegalBlock = { kind: "h2"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] };

const strip = (s: string) => s.replace(/^_+|_+$/g, "").replace(/\*\*/g, "");

/** `## ` headings, blank-line paragraphs (lines joined by a space), `- ` lists. */
export function parseLegal(text: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "p", text: strip(paragraph.join(" ")) });
    if (list.length) blocks.push({ kind: "ul", items: list.map(strip) });
    paragraph = [];
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (line.startsWith("## ")) {
      flush();
      blocks.push({ kind: "h2", text: strip(line.slice(3).trim()) });
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (paragraph.length) flush();
      list.push(line.slice(2).trim());
    } else {
      if (list.length) flush();
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

export const DRAFT_NOTE = "Drafted with an AI agent, not by a lawyer. Under professional legal review before the first sale.";

export const IMPRESSUM = `${DRAFT_NOTE}

## Information under § 5 DDG (German Digital Services Act)

{{OPERATOR_NAME}}

Sole proprietor (freelancer)

{{OPERATOR_ADDRESS}}, Germany

## Contact

Email: {{OPERATOR_EMAIL}}

Phone: {{OPERATOR_PHONE}}

## VAT identification number

{{OPERATOR_VAT_ID}}

## Responsible for content

{{OPERATOR_NAME}}, address as above.

## Product

GigOS Pro, a subscription key for the GigOS application. It is sold to businesses and freelancers only.

## Consumer dispute resolution

The operator does not sell to consumers. The operator is not willing or obliged to take part in dispute resolution before a consumer arbitration board.

## Third parties

GigOS uses the public API of Freelancer.com. The operator is not part of Freelancer.com and is not endorsed by it.`;

export const PRIVACY = `${DRAFT_NOTE}

Last updated: 2026-12-22

## 1. Controller

{{OPERATOR_NAME}}, {{OPERATOR_ADDRESS}}, Germany. Email: {{OPERATOR_EMAIL}}.

## 2. What the operator stores

- License key
- Your email, company name and VAT ID, as entered at checkout
- Stripe customer ID and subscription ID
- Subscription status, renewal date and timestamps

Stripe processes your payment data. Card details never reach the operator.

## 3. The GigOS app on your computer

The app runs on your computer. It fetches gigs from Freelancer.com directly. The operator's service never handles gig data.

To check whether a key is active, the app sends the key to the service about once a day (more often only while a check keeps failing and it retries). It sends nothing else. As with any internet request, your IP address reaches the server, and the hosting provider may log it.

## 4. Purposes and legal bases (GDPR)

- Selling and running your subscription, including the key check: contract, Art. 6(1)(b).
- Invoices and tax records: legal obligation, Art. 6(1)(c).
- Keeping the service secure, preventing misuse and handling legal claims: legitimate interests, Art. 6(1)(f).
- If you act for a company and are not the contract party yourself: legitimate interest in running the contract with your company, Art. 6(1)(f).

You need to give the checkout data to buy a subscription.

## 5. Recipients

- Stripe (Stripe Payments Europe, Ltd., Ireland): payment, invoicing and tax. Your license key is also stored on your Stripe subscription, so the operator can find it for you. Stripe also uses some data for its own purposes, under its own privacy policy.
- Vercel: hosting (processor), in an EU region where configured.
- A managed Postgres database provider (processor).

These providers may process data outside the EU, for example in the USA. Stripe and Vercel state that they are certified under the EU-US Data Privacy Framework.

## 6. Retention

- Invoices and accounting vouchers: 8 years (§ 147 AO, § 14b UStG). Other tax records may have to be kept for up to 10 years. These periods start at the end of the calendar year.
- Key records: deleted after the subscription ends, following a grace period for renewal and open questions, unless the law requires longer storage.

## 7. No tracking

No analytics, no tracking cookies, no newsletter.

## 8. Your rights

You may ask for access (Art. 15), correction (Art. 16), deletion (Art. 17), restriction (Art. 18) and data portability (Art. 20). Write to {{OPERATOR_EMAIL}}.

Right to object (Art. 21): you may object, for reasons arising from your particular situation, to processing based on Art. 6(1)(f).

You may complain to a supervisory authority (Art. 77), for example: Berliner Beauftragte für Datenschutz und Informationsfreiheit, Alt-Moabit 59-61, 10555 Berlin, mailbox@datenschutz-berlin.de.`;

export const TERMS = `${DRAFT_NOTE}

Last updated: 2026-12-22

## 1. Scope

These terms apply to the GigOS Pro subscription between {{OPERATOR_NAME}}, {{OPERATOR_ADDRESS}} (the operator), and you.

## 2. Businesses only

GigOS Pro is sold only to businesses and freelancers (Unternehmer, § 14 BGB), not to consumers. You confirm this when you buy.

## 3. What the key does

GigOS is a free, open-source app that runs on your computer. An active key raises two limits:

- any number of lanes (freelancing areas) instead of one
- up to 50 fetched gigs per lane per fetch instead of 10

The number of gigs depends on Freelancer.com. The operator promises no particular gigs, orders or income. You must follow Freelancer.com's terms yourself.

## 4. License and limits

You may use your key in your own business while your subscription is active. Do not share, publish or resell it.

The limits are checked inside the app on your computer and rely largely on your honesty. These terms do not reduce your rights under the open-source license of GigOS.

## 5. Price and payment

The price is shown at checkout. You pay monthly or yearly in advance through Stripe Checkout. VAT is calculated at checkout. For EU businesses with a valid VAT ID, reverse charge applies where the law provides it.

## 6. Term and cancellation

The subscription renews each month or year until cancelled. You may cancel at any time through the customer portal link in your Stripe receipt email. Access continues to the end of the paid period. There are no refunds for the running period. The operator may revoke the key if payment fails.

Either side may still end the contract for good cause.

## 7. Key check availability

The operator runs the key check with reasonable care but does not promise it will always be available. Maintenance and outages can occur.

## 8. Liability

The operator is liable without limit for intent and gross negligence, for injury to life, body or health, under the Product Liability Act, and for any guarantee given.

For slight negligence, the operator is liable only for breach of an essential duty (one needed to perform the contract, on which you may normally rely). Liability is then limited to the foreseeable damage typical for this contract.

Otherwise liability is excluded. Strict liability for defects that existed when the contract was made is excluded. This section also applies to persons acting for the operator.

## 9. Changes

The operator will email you changes at least six weeks before they take effect. Changes to price or core features apply only from your next renewal after that notice. If you do not agree, you can cancel before then.

## 10. Law and courts

German law applies. The UN Sales Convention does not apply. If you are a merchant (Kaufmann), a legal entity under public law or a special fund under public law, the courts at the operator's seat have jurisdiction.`;
