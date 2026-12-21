"use client";

/**
 * The user's band cut-offs, read once per request by the root layout from
 * gigos.profile.json and handed to every client component that shows a band
 * (chips, Discover's filters, the Board). Outside a provider the defaults
 * (Strong 75 / Stretch 50) apply.
 */

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_CUTOFFS, type FitCutoffs } from "@/lib/fit";

const FitCutoffsContext = createContext<FitCutoffs>(DEFAULT_CUTOFFS);

export function FitCutoffsProvider({ cutoffs, children }: { cutoffs: FitCutoffs; children: ReactNode }) {
  return <FitCutoffsContext.Provider value={cutoffs}>{children}</FitCutoffsContext.Provider>;
}

export function useFitCutoffs(): FitCutoffs {
  return useContext(FitCutoffsContext);
}
