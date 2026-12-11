"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { fetchJson } from "@/lib/fetch-json";

/**
 * Generate/Regenerate a tailored client proposal (GIGOS-001 §5) and link the
 * PDF once it exists. Generation is Mac-only; the API explains that when
 * pressed on the Vercel deployment.
 */
export function ProposalGenerator({ appId, hasProposal }: { appId: string; hasProposal: boolean }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    try {
      const body = await fetchJson<{
        ok: boolean;
        error?: string;
        target?: number;
        reachedTarget?: boolean;
        proposalPages?: number;
        warnings?: string[];
        grade?: { overall: number; verdict: string } | null;
      }>(`/api/pitch/${appId}`, { method: "POST" });
      if (!body.ok) throw new Error(body.error ?? "proposal generation failed");
      // THE BAR: a graded-but-below-target proposal stays readable but is NOT
      // marked ready — say so instead of a false "Proposal ready". A proposal
      // whose grading failed (grade null) is not demoted, so it takes the ready path.
      if (body.grade && body.reachedTarget === false) {
        toast.warning(
          `Graded ${body.grade.overall}/100 — below your ${body.target ?? 80} bar, proposal not marked ready`,
          { description: body.grade.verdict ?? "Regenerate or edit the proposal, then re-grade." },
        );
      } else {
        toast.success(
          body.grade
            ? `Proposal ready — graded ${body.grade.overall}/100`
            : "Proposal ready — draft generated",
          {
            description: body.warnings?.length
              ? body.warnings.join(" · ")
              : (body.grade?.verdict ?? "Proposal tailored to the brief. Proposal ready is now ON."),
          },
        );
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Proposal generation failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-hairline/60 pt-3">
      <button
        type="button"
        disabled={running}
        onClick={run}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold transition-all disabled:opacity-60",
          "border-0 bg-[linear-gradient(180deg,#E2C04F,#D4AF37)] text-[#1F2733] shadow-[0_0_0_1px_rgba(184,150,42,0.3)] hover:brightness-110",
        )}
      >
        {running ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> Generating… ~2–9 min
          </>
        ) : (
          <>
            <Sparkles className="size-3.5" /> {hasProposal ? "Regenerate proposal" : "Generate proposal"}
          </>
        )}
      </button>
      {hasProposal && !running && (
        <>
          <PitchLink href={`/api/pitch/${appId}/proposal.pdf`}>Proposal (PDF)</PitchLink>
          <PitchLink href={`/api/pitch/${appId}/proposal.html`}>Proposal (HTML)</PitchLink>
        </>
      )}
      <span className="text-[11px] text-ink-3">
        {hasProposal ? "Tailored from the live brief" : "Drafts a proposal from this brief · runs on the Mac"}
      </span>
    </div>
  );
}

function PitchLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline px-2.5 text-[12px] font-semibold text-ink-2 transition-colors hover:border-black/15 hover:text-foreground"
    >
      <FileText className="size-3.5" /> {children}
    </a>
  );
}
