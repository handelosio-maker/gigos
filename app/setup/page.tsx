import { Suspense } from "react";
import { SetupWizard } from "@/components/setup-wizard";
import { keySlotState } from "@/lib/key-slot";
import { refreshLicenseIfStale } from "@/lib/license";
import { LANES } from "@/lib/lanes";
import { readProfileSafe } from "@/lib/profile";

/**
 * Setup — the app door to gigos.profile.json. Same four steps as
 * `npm run setup`: lane → top 10 earners + 3 trends → fit → rates.
 * Read-only in demo mode (GIGOS_DEMO=1).
 */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const { first } = await searchParams;
  const isFirst = first === "1";
  const { profile, error } = readProfileSafe();
  const demo = process.env.GIGOS_DEMO === "1";
  void refreshLicenseIfStale();
  const keySlot = await keySlotState(process.env, { check: "never" });

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">{isFirst ? "Welcome" : "Setup"}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          {isFirst ? "Welcome to GigOS" : "Tell GigOS what you bid on"}
        </h1>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          {isFirst ? (
            <>Pick your lane; everything else follows. GigOS fetches your first gigs the moment you save.</>
          ) : (
            <>
              Pick your lane, see who earns most in it and the skills they share, choose 3 of those trends, and say
              what counts as a fit for you. The same four questions as <code className="font-mono text-[12.5px]">npm run setup</code>.
            </>
          )}
        </p>
      </header>

      <Suspense fallback={null}>
        <SetupWizard initial={profile} lanes={LANES} demo={demo} profileError={error} first={isFirst} keySlot={keySlot} />
      </Suspense>
    </div>
  );
}
