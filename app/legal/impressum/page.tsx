import { notFound } from "next/navigation";
import { LegalPage } from "@/components/legal-page";
import { isService } from "@/lib/role";
import { IMPRESSUM } from "@/lib/service/legal-text";

export const metadata = { title: "Impressum · GigOS" };

export default function ImpressumPage() {
  if (!isService()) notFound();
  return <LegalPage eyebrow="Legal" title="Impressum" text={IMPRESSUM} />;
}
