import { notFound } from "next/navigation";
import { LegalPage } from "@/components/legal-page";
import { isService } from "@/lib/role";
import { PRIVACY } from "@/lib/service/legal-text";

export const metadata = { title: "Privacy · GigOS" };

export default function PrivacyPage() {
  if (!isService()) notFound();
  return <LegalPage eyebrow="Legal" title="Privacy policy" text={PRIVACY} />;
}
