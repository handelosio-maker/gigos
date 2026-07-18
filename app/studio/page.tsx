import { Wand2 } from "lucide-react";
import { getScoutJobs } from "@/lib/queries";
import { StudioForm } from "@/components/studio-form";

export default async function StudioPage() {
  const jobs = await getScoutJobs("new");

  return (
    <div className="mx-auto max-w-[860px] px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
          Proposal Studio
        </p>
        <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-foreground">
          <Wand2 className="size-6 text-accent-hi" />
          Draft a winning proposal
        </h1>
        <p className="mt-2 max-w-[62ch] text-[13.5px] leading-relaxed text-ink-2">
          Pick a scouted gig or paste any client brief. The studio reads it against your real
          skills and past work, writes a tailored proposal and cover note grounded only in facts
          from your profile, grades it on clarity, relevance, pricing and CTA, and refines until it
          hits your target score. The proposal lands on the gig card, ready to send.
        </p>
      </header>

      <StudioForm jobs={jobs} />
    </div>
  );
}
