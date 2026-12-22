import { Suspense } from "react";
import { SetupWizard } from "@/components/setup-wizard";
import { LANES } from "@/lib/lanes";
import { readProfileSafe } from "@/lib/profile";

/**
 * Setup — the app door to gigos.profile.json. Same four steps as
 * `npm run setup`: lane → top 10 earners + 3 trends → fit → rates.
 * Read-only in demo mode (GIGOS_DEMO=1).
 */
export default function SetupPage() {
  const { profile, error } = readProfileSafe();
  const demo = process.env.GIGOS_DEMO === "1";

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Setup</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Tell GigOS what you bid on</h1>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          Pick your lane, see who earns most in it and the skills they share, choose 3 of those trends, and say
          what counts as a fit for you. The same four questions as <code className="font-mono text-[12.5px]">npm run setup</code>.
        </p>
      </header>

      <Suspense fallback={null}>
        <SetupWizard initial={profile} lanes={LANES} demo={demo} profileError={error} />
      </Suspense>
    </div>
  );
}
