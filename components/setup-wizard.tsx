"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchJson } from "@/lib/fetch-json";
import { FIT_WEIGHT_KEYS, FIT_WEIGHT_LABELS, validateFit, type FitSettings, type FitWeightKey } from "@/lib/fit";
import type { KeySlotState } from "@/lib/key-slot";
import { GATE_LINE, PLAN_NAME } from "@/lib/pro";
import { laneDef, otherLane, type LaneDef } from "@/lib/lanes";
import type { LiveGigsResult } from "@/lib/live-gigs";
import { laneFromPick, upsertLane, type Lane, type MarketSnapshot, type ProfileV2 } from "@/lib/profile-shape";
import { cn } from "@/lib/utils";

/**
 * The four setup steps as one page: `?step=lane|market|fit|rates`, `?add=1`
 * appends the lane instead of replacing the list. Same order and copy as the
 * terminal door; every input is disabled in the demo.
 */

type Step = "lane" | "market" | "fit" | "rates" | "key";
const FOUR_STEPS: { key: Step; n: number; label: string }[] = [
  { key: "lane", n: 1, label: "Lane" },
  { key: "market", n: 2, label: "Market" },
  { key: "fit", n: 3, label: "Fit" },
  { key: "rates", n: 4, label: "Rates" },
];
/** The Key step exists only once there is somewhere to buy a key. */
const KEY_STEP = { key: "key" as Step, n: 5, label: "Key" };
const OTHER = "other";

type MarketResponse = { ok: true; snapshot: MarketSnapshot; cached: boolean } | { ok: false; error: string };
type SaveResponse = { ok: true; rebanded: number; rescored: number } | { ok: false; error: string };
type FetchResponse = { ok: true; result: LiveGigsResult } | { ok: false; error: string };
type KeyResponse = ({ ok: true } & KeySlotState) | { ok: false; error: string };

const distinct = (xs: string[]) => [...new Map(xs.map((t) => [t.trim().toLowerCase(), t.trim()])).values()].filter(Boolean);
const money = (rate: number | null) => (rate == null ? "—" : `$${rate}/h`);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function SetupWizard({
  initial,
  lanes,
  demo,
  profileError = null,
  first = false,
  keySlot: initialKeySlot,
}: {
  initial: ProfileV2;
  lanes: LaneDef[];
  demo: boolean;
  /** Set when gigos.profile.json exists but could not be read; saving replaces it. */
  profileError?: string | null;
  /** First run: after saving, fetch the first gigs so Discover is not empty. */
  first?: boolean;
  /** The plan in force and the key's last known state. */
  keySlot: KeySlotState;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [keySlot, setKeySlot] = useState<KeySlotState>(initialKeySlot);
  const STEPS = keySlot.live ? [...FOUR_STEPS, KEY_STEP] : FOUR_STEPS;
  const stepParam = params.get("step");
  const step: Step = STEPS.some((s) => s.key === stepParam) ? (stepParam as Step) : "lane";
  const add = params.get("add") === "1";
  /** The gate is up: the tier is live and this machine is on the free plan. */
  const gated = keySlot.live && keySlot.tier === "free";
  const [keyInput, setKeyInput] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);

  // Preselect the current lane when changing it (not when adding one).
  const current: Lane | undefined = add ? undefined : initial.lanes[0];
  const currentIsOther = current?.id.startsWith("other:") ?? false;
  const [laneChoice, setLaneChoice] = useState<string>(() =>
    current ? (currentIsOther ? OTHER : laneDef(current.id) ? current.id : "") : "",
  );
  const [otherText, setOtherText] = useState(() => (currentIsOther ? (current?.label ?? "") : ""));
  const [picked, setPicked] = useState<string[]>(() => current?.trends ?? []);
  const [manual, setManual] = useState<string[]>(["", "", ""]);
  const [custom, setCustom] = useState("");
  const [market, setMarket] = useState<{ laneId: string; snapshot: MarketSnapshot } | null>(() =>
    current?.market ? { laneId: current.id, snapshot: current.market } : null,
  );
  const [marketError, setMarketError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [weights, setWeights] = useState<Record<FitWeightKey, string>>(() =>
    Object.fromEntries(FIT_WEIGHT_KEYS.map((k) => [k, String(initial.fit.weights[k])])) as Record<FitWeightKey, string>,
  );
  const [cutoffs, setCutoffs] = useState({ strong: String(initial.fit.cutoffs.strong), stretch: String(initial.fit.cutoffs.stretch) });
  const [floor, setFloor] = useState({ hourly: String(initial.budgetFloor.hourlyUsd), fixed: String(initial.budgetFloor.fixedUsd) });
  const [offLane, setOffLane] = useState(initial.offLane.join(", "));
  const [saving, setSaving] = useState(false);

  const def: LaneDef | null = useMemo(() => {
    if (laneChoice === OTHER) return otherText.trim() ? otherLane(otherText) : null;
    return laneDef(laneChoice) ?? null;
  }, [laneChoice, otherText]);
  /** What the market API is asked for: curated id, or `other:<typed text>`. */
  const laneParam = def ? (laneChoice === OTHER ? `other:${otherText.trim()}` : def.id) : null;

  const snapshot = def && market?.laneId === def.id ? market.snapshot : null;
  const trends = snapshot ? distinct(picked) : distinct(manual);

  // Picked trends belong to a lane: switching lanes starts the pick over
  // (back to the current lane restores what was saved).
  const lastLaneId = useRef<string | undefined>(current?.id);
  useEffect(() => {
    const id = def?.id;
    if (id === lastLaneId.current) return;
    lastLaneId.current = id;
    setPicked(id && id === current?.id ? (current?.trends ?? []) : []);
    setManual(["", "", ""]);
    setHint(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def?.id]);

  const fit: { value: FitSettings | null; error: string | null } = useMemo(() => {
    try {
      const value = validateFit({
        weights: Object.fromEntries(FIT_WEIGHT_KEYS.map((k) => [k, Number(weights[k])])),
        cutoffs: { strong: Number(cutoffs.strong), stretch: Number(cutoffs.stretch) },
      });
      return { value, error: null };
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [weights, cutoffs]);

  const floorValues = { hourlyUsd: Number(floor.hourly), fixedUsd: Number(floor.fixed) };
  const floorOk = [floorValues.hourlyUsd, floorValues.fixedUsd].every((n) => Number.isFinite(n) && n >= 0);

  const go = (s: Step) => {
    const q = new URLSearchParams({ step: s });
    if (add) q.set("add", "1");
    if (first) q.set("first", "1"); // first run stays first run through all four steps
    router.push(`/setup?${q.toString()}`);
  };

  // Market: fetch when the step opens for a lane we have no snapshot for.
  useEffect(() => {
    if (step !== "market" || !def || !laneParam || snapshot || loading) return;
    let cancelled = false;
    setLoading(true);
    setMarketError(null);
    fetchJson<MarketResponse>(`/api/setup/market?lane=${encodeURIComponent(laneParam)}`)
      .then((r) => {
        if (cancelled) return;
        if (r.ok) setMarket({ laneId: def.id, snapshot: r.snapshot });
        else setMarketError(r.error);
      })
      .catch((err) => !cancelled && setMarketError(err instanceof Error ? err.message : String(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, def?.id, snapshot]);

  const refreshMarket = async () => {
    if (!def || !laneParam) return;
    setLoading(true);
    setMarketError(null);
    try {
      const r = await fetchJson<MarketResponse>(`/api/setup/market?lane=${encodeURIComponent(laneParam)}&refresh=1`);
      if (r.ok) {
        setMarket({ laneId: def.id, snapshot: r.snapshot });
        toast.success(`Market refreshed · ${r.snapshot.pool} profiles read`);
      } else setMarketError(r.error);
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const toggleTrend = (skill: string) => {
    setHint(null);
    const has = picked.some((t) => t.toLowerCase() === skill.toLowerCase());
    if (has) return setPicked(picked.filter((t) => t.toLowerCase() !== skill.toLowerCase()));
    if (picked.length >= 3) return setHint("Pick exactly 3 — untick one first.");
    setPicked([...picked, skill]);
  };
  const addCustom = () => {
    const t = custom.trim();
    if (!t) return;
    toggleTrend(t);
    setCustom("");
  };

  const save = async () => {
    if (!def || trends.length !== 3 || !fit.value || !floorOk) return;
    setSaving(true);
    try {
      const lane: Lane = { ...laneFromPick(def, trends), ...(snapshot ? { market: snapshot } : {}) };
      const base = add ? initial : { ...initial, lanes: [] };
      const next: ProfileV2 = {
        ...upsertLane(base, lane),
        fit: fit.value,
        budgetFloor: floorValues,
        offLane: distinct(offLane.split(",")),
      };
      const r = await fetchJson<SaveResponse>("/api/setup/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile: next }),
      });
      if (!r.ok) throw new Error(r.error);
      const effects = [r.rebanded ? `${r.rebanded} gigs re-banded` : "", r.rescored ? `${r.rescored} briefs re-scored` : ""].filter(Boolean);
      toast.success(`Saved · lane “${def.label}” with ${trends.join(", ")}${effects.length ? ` · ${effects.join(", ")}` : ""}`);
      if (first) {
        try {
          const f = await fetchJson<FetchResponse>("/api/setup/fetch", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
          if (!f.ok) toast.error(`Couldn't fetch your first gigs: ${f.error}`);
          else if (f.result.skipped) toast.error(f.result.skipped);
          else toast.message([...f.result.lanes.map((l) => `${l.label}: ${l.kept} gigs`), f.result.notice].filter(Boolean).join(" · "));
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't fetch your first gigs; use Fetch live gigs on Discover.");
        }
      }
      router.push("/triage");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the profile.");
    } finally {
      setSaving(false);
    }
  };

  const stepOk: Record<Step, boolean> = {
    lane: !!def,
    market: trends.length === 3,
    fit: !!fit.value,
    rates: floorOk,
    key: true,
  };

  const checkKey = async () => {
    setKeyBusy(true);
    try {
      const r = await fetchJson<KeyResponse>("/api/setup/key?check=1");
      if (!r.ok) throw new Error(r.error);
      setKeySlot(r);
      toast.message(r.tier === "pro" ? `${PLAN_NAME} active${r.renewsAt ? ` until ${fmtDate(r.renewsAt)}` : ""}` : `Free · ${r.reason ?? "no key"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't check the key.");
    } finally {
      setKeyBusy(false);
    }
  };
  const submitKey = async (key: string) => {
    setKeyBusy(true);
    try {
      const r = await fetchJson<KeyResponse>("/api/setup/key", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
      });
      if (!r.ok) throw new Error(r.error);
      setKeySlot(r);
      setKeyInput("");
      if (!key) toast.success("Key removed");
      else if (r.tier === "pro") toast.success(`Key saved · ${PLAN_NAME} active${r.renewsAt ? ` until ${fmtDate(r.renewsAt)}` : ""}`);
      else if (r.reason === "key not checked yet") toast.message("Key saved · couldn't reach the GigOS service; it will be checked at the next fetch.");
      else toast.error(`Key saved · not accepted: ${r.reason}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the key.");
    } finally {
      setKeyBusy(false);
    }
  };

  const gateLine = (
    <span data-gate-line>
      {GATE_LINE}{" "}
      <a data-unlock href={keySlot.unlockUrl} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
        Unlock
      </a>
    </span>
  );

  return (
    <section data-step={step} className="space-y-5">
      {profileError && (
        <p data-profile-error className="rounded-xl border border-[#C2410C]/40 bg-[#C2410C]/10 px-4 py-3 text-[13px] text-ink-2">
          {profileError}. The app is running on the default settings. Saving here replaces that file, or fix it by hand
          and reload.
        </p>
      )}
      {demo && (
        <p
          data-demo-notice
          className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-[13px] text-ink-2"
        >
          Demo profile — read-only. Run <code className="font-mono text-[12px]">npm run setup</code> on your real GigOS to pick
          your own lane, trends and fit criteria.
        </p>
      )}

      <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-medium text-ink-3">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => go(s.key)}
              className={cn(
                "rounded-md px-1.5 py-0.5 tabular-nums transition-colors hover:text-foreground",
                s.key === step && "bg-primary/15 text-foreground",
              )}
            >
              {s.n} {s.label}
            </button>
            {i < STEPS.length - 1 && <span aria-hidden>·</span>}
          </li>
        ))}
        {add && <li className="rounded-md border border-hairline px-1.5 py-0.5">Adding a lane</li>}
      </ol>

      <fieldset disabled={demo || saving} className="contents">
        {step === "lane" && (
          <Card>
            <CardHeader>
              <CardTitle>1/4 · Your lane</CardTitle>
              <CardDescription>
                The freelancing you bid in. GigOS fetches the lane&apos;s market next.
                {initial.lanes.length > 0 && !add && (
                  <>
                    {" "}
                    Saving replaces your current {initial.lanes.length === 1 ? "lane" : "lanes"} (
                    {initial.lanes.map((l) => l.label).join(", ")}).{" "}
                    {gated ? (
                      <span aria-disabled="true" data-add-disabled className="text-ink-3 line-through">
                        Add a lane instead
                      </span>
                    ) : (
                      <Link href="/setup?step=lane&add=1" className="underline underline-offset-2">
                        Add a lane instead
                      </Link>
                    )}
                    .
                  </>
                )}
                {add && initial.lanes.length > 0 && <> This lane is added to {initial.lanes.map((l) => l.label).join(", ")}.</>}
                {gated && initial.lanes.length > 0 && (
                  <>
                    <br />
                    {gateLine}
                  </>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {lanes.map((l) => (
                  <label
                    key={l.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border border-hairline px-3 py-2.5 text-[13.5px] transition-colors hover:bg-black/[0.02]",
                      laneChoice === l.id && "border-primary bg-primary/10",
                    )}
                  >
                    <input type="radio" name="lane" value={l.id} checked={laneChoice === l.id} onChange={() => setLaneChoice(l.id)} />
                    <span>{l.label}</span>
                    <span className="ml-auto text-[11px] text-ink-3">{l.query}</span>
                  </label>
                ))}
                <label
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border border-hairline px-3 py-2.5 text-[13.5px] transition-colors hover:bg-black/[0.02]",
                    laneChoice === OTHER && "border-primary bg-primary/10",
                  )}
                >
                  <input type="radio" name="lane" value={OTHER} checked={laneChoice === OTHER} onChange={() => setLaneChoice(OTHER)} />
                  <span>Other</span>
                  <Input
                    name="lane-other"
                    placeholder="e.g. Video Editing"
                    value={otherText}
                    onFocus={() => setLaneChoice(OTHER)}
                    onChange={(e) => setOtherText(e.target.value)}
                    className="ml-auto h-7 max-w-[180px] text-[13px]"
                  />
                </label>
              </div>
              <div className="mt-5 flex justify-end">
                <Button onClick={() => go("market")} disabled={!stepOk.lane}>
                  Next · see the market
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "market" && (
          <Card>
            <CardHeader>
              <CardTitle>2/4 · Top 10 earners in {def?.label ?? "your lane"}</CardTitle>
              <CardDescription>
                From Freelancer.com&apos;s public directory: profiles with 3+ completed jobs, ranked by earnings score. Below
                them, the skills they share — a count, not advice. Pick the 3 that are yours.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {!def && (
                <p className="text-[13.5px] text-ink-2">
                  Pick a lane first.{" "}
                  <button type="button" className="underline underline-offset-2" onClick={() => go("lane")}>
                    Back to step 1
                  </button>
                </p>
              )}
              {def && loading && <p className="text-[13.5px] text-ink-2">Fetching the {def.label} market from Freelancer.com…</p>}
              {def && snapshot && (
                <>
                  <div className="overflow-x-auto rounded-xl border border-hairline">
                    <table data-market className="w-full text-[13px]">
                      <thead className="bg-black/[0.02] text-left text-[11px] uppercase tracking-[0.1em] text-ink-3">
                        <tr>
                          <th className="px-3 py-2 font-semibold">#</th>
                          <th className="px-3 py-2 font-semibold">Name</th>
                          <th className="px-3 py-2 font-semibold">Rate</th>
                          <th className="px-3 py-2 font-semibold">Rating</th>
                          <th className="px-3 py-2 font-semibold">Jobs</th>
                          <th className="px-3 py-2 font-semibold">Country</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshot.top.map((p, i) => (
                          <tr key={p.username} className="border-t border-hairline/60">
                            <td className="px-3 py-2 tabular-nums text-ink-3">{i + 1}</td>
                            <td className="px-3 py-2">
                              <a href={p.url} target="_blank" rel="noreferrer" className="font-medium underline-offset-2 hover:underline">
                                {p.name}
                              </a>
                            </td>
                            <td className="px-3 py-2 tabular-nums">{money(p.rate)}</td>
                            <td className="px-3 py-2 tabular-nums">{p.rating == null ? "—" : p.rating.toFixed(1)}</td>
                            <td className="px-3 py-2 tabular-nums">{p.jobs}</td>
                            <td className="px-3 py-2">{p.country ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[12px] text-ink-3">
                    {snapshot.pool} profiles read · market fetched {fmtDate(snapshot.fetchedAt)} ·{" "}
                    <button type="button" onClick={refreshMarket} className="underline underline-offset-2 hover:text-foreground">
                      Refresh market
                    </button>
                  </p>

                  <div>
                    <p className="mb-2 text-[13.5px] font-medium">Skills they share — pick 3 ({trends.length}/3)</p>
                    <div className="flex flex-wrap gap-2">
                      {snapshot.trends.map((t) => {
                        const on = picked.some((x) => x.toLowerCase() === t.skill.toLowerCase());
                        return (
                          <label
                            key={t.skill}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 rounded-full border border-hairline px-3 py-1.5 text-[13px] transition-colors hover:bg-black/[0.02]",
                              on && "border-primary bg-primary/10",
                            )}
                          >
                            <input type="checkbox" name="trend" value={t.skill} checked={on} onChange={() => toggleTrend(t.skill)} />
                            <span>{t.skill}</span>
                            <span className="tabular-nums text-[11px] text-ink-3">{t.count} of {snapshot.top.length}</span>
                          </label>
                        );
                      })}
                      {picked
                        .filter((p) => !snapshot.trends.some((t) => t.skill.toLowerCase() === p.toLowerCase()))
                        .map((p) => (
                          <label
                            key={p}
                            className="flex cursor-pointer items-center gap-2 rounded-full border border-primary bg-primary/10 px-3 py-1.5 text-[13px]"
                          >
                            <input type="checkbox" name="trend" value={p} checked onChange={() => toggleTrend(p)} />
                            <span>{p}</span>
                            <span className="text-[11px] text-ink-3">yours</span>
                          </label>
                        ))}
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <Input
                        name="trend-custom"
                        placeholder="or type a skill of your own"
                        value={custom}
                        onChange={(e) => setCustom(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustom())}
                        className="h-8 max-w-[260px] text-[13px]"
                      />
                      <Button type="button" variant="outline" size="sm" onClick={addCustom} disabled={!custom.trim()}>
                        Add
                      </Button>
                    </div>
                    {hint && <p className="mt-2 text-[12.5px] text-[#C2410C]">{hint}</p>}
                  </div>
                </>
              )}
              {def && !snapshot && !loading && marketError && (
                <div className="space-y-3">
                  <p className="text-[13.5px] text-ink-2">{marketError}</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {manual.map((v, i) => (
                      <Input
                        key={i}
                        name="trend-manual"
                        placeholder={`Trend ${i + 1}`}
                        value={v}
                        onChange={(e) => setManual(manual.map((m, j) => (j === i ? e.target.value : m)))}
                      />
                    ))}
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={refreshMarket}>
                    Try Freelancer.com again
                  </Button>
                </div>
              )}
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => go("lane")}>
                  Back
                </Button>
                <Button onClick={() => go("fit")} disabled={!stepOk.market}>
                  Next · what counts as a fit
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "fit" && (
          <Card>
            <CardHeader>
              <CardTitle>3/4 · What counts as a fit for you?</CardTitle>
              <CardDescription>
                Weights say what matters most when GigOS scores a brief (whole numbers; they need not add up to 100).
                Cut-offs turn the 0–100 score into Strong / Stretch / Skip.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {FIT_WEIGHT_KEYS.map((k) => (
                  <div key={k} className="space-y-1.5">
                    <Label htmlFor={`weight-${k}`} className="text-[12.5px]">
                      <span className="capitalize">{k}</span>
                      <span className="block text-[11px] font-normal text-ink-3">{FIT_WEIGHT_LABELS[k]}</span>
                    </Label>
                    <Input
                      id={`weight-${k}`}
                      name={`weight-${k}`}
                      type="number"
                      min={0}
                      step={1}
                      value={weights[k]}
                      onChange={(e) => setWeights({ ...weights, [k]: e.target.value })}
                    />
                  </div>
                ))}
              </div>
              <div className="grid max-w-[420px] gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cutoff-strong" className="text-[12.5px]">
                    Strong from
                  </Label>
                  <Input
                    id="cutoff-strong"
                    name="cutoff-strong"
                    type="number"
                    min={1}
                    max={100}
                    value={cutoffs.strong}
                    onChange={(e) => setCutoffs({ ...cutoffs, strong: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cutoff-stretch" className="text-[12.5px]">
                    Stretch from
                  </Label>
                  <Input
                    id="cutoff-stretch"
                    name="cutoff-stretch"
                    type="number"
                    min={1}
                    max={100}
                    value={cutoffs.stretch}
                    onChange={(e) => setCutoffs({ ...cutoffs, stretch: e.target.value })}
                  />
                </div>
              </div>
              {fit.error && <p className="text-[12.5px] text-[#C2410C]">{fit.error}</p>}
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => go("market")}>
                  Back
                </Button>
                <Button onClick={() => go("rates")} disabled={!stepOk.fit}>
                  Next · your rates
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "rates" && (
          <Card>
            <CardHeader>
              <CardTitle>4/4 · Rates</CardTitle>
              <CardDescription>
                Briefs at or above your floor count as in budget. Never-want words knock a brief down whatever else it says.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid max-w-[640px] gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="floor-hourly" className="text-[12.5px]">
                    Hourly floor ($/h)
                  </Label>
                  <Input id="floor-hourly" name="floor-hourly" type="number" min={0} value={floor.hourly} onChange={(e) => setFloor({ ...floor, hourly: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="floor-fixed" className="text-[12.5px]">
                    Fixed floor ($)
                  </Label>
                  <Input id="floor-fixed" name="floor-fixed" type="number" min={0} value={floor.fixed} onChange={(e) => setFloor({ ...floor, fixed: e.target.value })} />
                </div>
                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="off-lane" className="text-[12.5px]">
                    Never-want words (comma-separated)
                  </Label>
                  <Input id="off-lane" name="off-lane" placeholder="logo, data entry" value={offLane} onChange={(e) => setOffLane(e.target.value)} />
                </div>
              </div>
              <p className="text-[12.5px] text-ink-3">
                Saving writes gigos.profile.json, re-bands your gigs with the new cut-offs and re-scores open briefs with the new
                weights. Nothing leaves your machine.
              </p>
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => go("fit")}>
                  Back
                </Button>
                <Button data-action="save" onClick={save} disabled={!def || trends.length !== 3 || !fit.value || !floorOk || demo}>
                  {saving ? "Saving…" : add ? "Add this lane" : "Save"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "key" && keySlot.live && (
          <Card>
            <CardHeader>
              <CardTitle>5 · Your {PLAN_NAME} key</CardTitle>
              <CardDescription>
                {keySlot.tier === "pro" ? (
                  <>
                    {PLAN_NAME} active{keySlot.renewsAt ? ` until ${fmtDate(keySlot.renewsAt)}` : ""}: every lane, up to 50 gigs a lane.
                  </>
                ) : (
                  <>
                    Free: 1 lane, 10 gigs per lane.{keySlot.hasKey && keySlot.reason ? ` Your key: ${keySlot.reason}.` : ""} {gateLine}
                  </>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid max-w-[640px] gap-2 sm:grid-cols-[1fr_auto_auto]">
                <Input
                  name="gigos-key"
                  placeholder={keySlot.hasKey ? "A key is saved in .env.local — paste a new one to replace it" : "gk_…"}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button type="button" variant="outline" data-action="check-key" onClick={checkKey} disabled={keyBusy || !keySlot.hasKey}>
                  Check
                </Button>
                <Button type="button" data-action="save-key" onClick={() => submitKey(keyInput)} disabled={keyBusy || !keyInput.trim()}>
                  {keyBusy ? "Working…" : "Save key"}
                </Button>
              </div>
              <p className="text-[12.5px] text-ink-3">
                The key is written to <code className="font-mono text-[12px]">.env.local</code> on this machine and checked with the
                GigOS service once a day. Your lanes, weights and gigs stay here.
                {keySlot.hasKey && (
                  <>
                    {" "}
                    <button type="button" data-action="remove-key" className="underline underline-offset-2 hover:text-foreground" onClick={() => submitKey("")} disabled={keyBusy}>
                      Remove the key
                    </button>
                    .
                  </>
                )}
              </p>
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => go("rates")}>
                  Back
                </Button>
                <Button variant="ghost" onClick={() => router.push("/triage")}>
                  Back to Discover
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </fieldset>
    </section>
  );
}
