import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FitCutoffsProvider } from "@/lib/fit-context";
import { readProfileSafe } from "@/lib/profile";
import { getNavCounts } from "@/lib/queries";

/**
 * The app's document body: the shell, the band cut-offs and the nav counts.
 * Imported dynamically by the root layout only under the app role, so the
 * service deployment never loads the database or the profile.
 */
export async function AppDocument({ children }: { children: React.ReactNode }) {
  const counts = await getNavCounts();
  // The user's band cut-offs, read once per request; every chip, filter and board follows them.
  const { profile, error: profileError } = readProfileSafe();
  if (profileError) console.error(`[gigos] ${profileError} — using the default cut-offs; open /setup to replace the file.`);

  return (
    <>
      <TooltipProvider>
        <FitCutoffsProvider cutoffs={profile.fit.cutoffs}>
          <AppShell counts={counts}>{children}</AppShell>
        </FitCutoffsProvider>
      </TooltipProvider>
      <Toaster position="bottom-right" />
    </>
  );
}
