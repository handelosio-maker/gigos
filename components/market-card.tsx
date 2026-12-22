"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Radar } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fetchJson } from "@/lib/fetch-json";
import type { LiveGigsResult } from "@/lib/live-gigs";

/**
 * The lane strip at the top of Discover: which lanes GigOS fetches for, the
 * 3 trends each targets, what the lane's top earners charge, when the market
 * was last fetched — and the "Fetch live gigs" button (10 per lane).
 */

export interface LaneCard {
  id: string;
  label: string;
  trends: string[];
  rateRange: { min: number; max: number } | null;
  fetchedAt: string | null;
}

/** Set when the Pro switch is on and this machine is on the free plan. */
export interface LaneGate {
  line: string;
  unlockUrl: string;
  /** How many of the lanes the free plan fetches (the first ones). */
  allowed: number;
  perLane: number;
}

type FetchResponse = { ok: true; result: LiveGigsResult } | { ok: false; error: string };

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function MarketCard({ lanes, gate = null }: { lanes: LaneCard[]; gate?: LaneGate | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const fetchLive = async () => {
    setPending(true);
    try {
      const r = await fetchJson<FetchResponse>("/api/setup/fetch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!r.ok) throw new Error(r.error);
      if (r.result.skipped) toast.error(r.result.skipped);
      else if (r.result.lanes.length === 0) toast.message("No lanes to fetch for yet.");
      else toast.success(r.result.lanes.map((l) => `${l.label}: ${l.kept} kept`).join(" · "));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't fetch live gigs.");
    } finally {
      setPending(false);
    }
  };

  return (
    <aside
      data-market-card
      className="mb-5 flex flex-wrap items-start gap-x-6 gap-y-3 rounded-2xl border border-hairline bg-card px-4 py-3.5 text-[13px]"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        {lanes.length === 0 ? (
          <p className="text-ink-2">
            No lane yet.{" "}
            <Link href="/setup" className="font-medium text-foreground underline underline-offset-2">
              Set up GigOS
            </Link>{" "}
            to pick what you bid on.
          </p>
        ) : (
          lanes.map((l, i) => {
            const waiting = !!gate && i >= gate.allowed;
            return (
              <p key={l.id} data-lane={l.id} {...(waiting ? { "data-lane-waiting": "" } : {})} className={waiting ? "text-ink-3" : "text-ink-2"}>
                <span className={waiting ? "font-semibold" : "font-semibold text-foreground"}>{l.label}</span>
                <span className="text-ink-3"> · </span>
                {l.trends.length ? l.trends.join(", ") : "no trends picked"}
                <span className="text-ink-3"> · </span>
                {l.rateRange ? `top-earner rate $${l.rateRange.min}–${l.rateRange.max}/h` : "rate unknown"}
                <span className="text-ink-3"> · </span>
                {l.fetchedAt ? `market fetched ${fmtDate(l.fetchedAt)}` : "market not fetched"}
                {gate && !waiting && <span className="text-ink-3"> · free: {gate.perLane} per lane</span>}
                {waiting && <span> · waiting for a key</span>}
              </p>
            );
          })
        )}
        {lanes.length > 0 && (
          <p className="text-[12px] text-ink-3">
            <Link href="/setup?step=lane" className="underline underline-offset-2 hover:text-foreground">
              change
            </Link>
            <span> · </span>
            <Link href="/setup?step=lane&add=1" className="underline underline-offset-2 hover:text-foreground">
              add a lane
            </Link>
            {gate && (
              <>
                <span> · </span>
                <span data-gate-line>{gate.line}</span>{" "}
                <a data-unlock href={gate.unlockUrl} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
                  Unlock
                </a>
              </>
            )}
          </p>
        )}
      </div>
      <Button data-action="fetch-live" size="sm" variant="outline" onClick={fetchLive} disabled={pending || lanes.length === 0}>
        <Radar className="size-3.5" data-icon="inline-start" />
        {pending ? "Fetching…" : "Fetch live gigs"}
      </Button>
    </aside>
  );
}
