import { notFound } from "next/navigation";
import { LegalPage } from "@/components/legal-page";
import { isService } from "@/lib/role";
import { TERMS } from "@/lib/service/legal-text";

export const metadata = { title: "Terms · GigOS" };

export default function TermsPage() {
  if (!isService()) notFound();
  return <LegalPage eyebrow="Legal" title="Terms of the GigOS Pro subscription" text={TERMS} />;
}
