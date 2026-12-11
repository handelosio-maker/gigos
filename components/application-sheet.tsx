"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect } from "@/components/form-controls";
import { FitChip } from "@/components/chips";
import {
  BOARD_COLUMNS,
  CLOSED_STATUSES,
  DONE_STATUSES,
  BUDGET_FIT_META,
  SCOPES,
  SCOPE_META,
  PLATFORMS,
  RATE_TYPES,
  RATE_TYPE_META,
  STATUS_META,
  ENGAGEMENTS,
  ENGAGEMENT_META,
  type BudgetFit,
} from "@/lib/constants";
import { SCOUT_EVENTS, type NewGigPrefill } from "@/lib/ui-events";
import { createApplication, loadApplication, updateApplication } from "@/lib/actions";
import type { GigInput } from "@/lib/types";
import type { Gig } from "@/lib/db/schema";

const EMPTY: GigInput = {
  client: "",
  gigTitle: "",
  platform: "scraper",
  status: "to_bid",
  fitScore: null,
  budgetFit: "unknown",
  location: "",
  engagement: "",
  scope: "",
  budget: "",
  rateType: "",
  valueAmount: null,
  proposalUrl: "",
  briefUrl: "",
  isProposalReady: false,
  pitchVariant: "",
  proposalPdfPath: "",
  nextAction: "",
  nextActionDue: "",
  notes: "",
};

function appToInput(a: Gig): GigInput {
  return {
    client: a.client,
    gigTitle: a.gigTitle,
    platform: a.platform,
    status: a.status,
    fitScore: a.fitScore,
    budgetFit: a.budgetFit,
    location: a.location ?? "",
    engagement: a.engagement ?? "",
    scope: a.scope ?? "",
    budget: a.budget ?? "",
    rateType: a.rateType ?? "",
    valueAmount: a.valueAmount,
    proposalUrl: a.proposalUrl ?? "",
    briefUrl: a.briefUrl ?? "",
    isProposalReady: a.isProposalReady,
    pitchVariant: a.pitchVariant ?? "",
    proposalPdfPath: a.proposalPdfPath ?? "",
    nextAction: a.nextAction ?? "",
    nextActionDue: a.nextActionDue ? format(a.nextActionDue, "yyyy-MM-dd") : "",
    notes: a.notes ?? "",
  };
}

const STATUS_OPTIONS = [...BOARD_COLUMNS, ...DONE_STATUSES, ...CLOSED_STATUSES];

export function ApplicationSheet() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"new" | "edit">("new");
  const [editId, setEditId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<GigInput>(EMPTY);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    function onNew(e: Event) {
      const prefill = (e as CustomEvent<NewGigPrefill>).detail ?? {};
      setMode("new");
      setEditId(null);
      setForm({ ...EMPTY, ...cleanPrefill(prefill) });
      setLoading(false);
      setOpen(true);
    }
    async function onEdit(e: Event) {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (!id) return;
      setMode("edit");
      setEditId(id);
      setLoading(true);
      setOpen(true);
      const app = await loadApplication(id);
      if (app) setForm(appToInput(app));
      else toast.error("Gig not found.");
      setLoading(false);
    }
    window.addEventListener(SCOUT_EVENTS.newApplication, onNew);
    window.addEventListener(SCOUT_EVENTS.editApplication, onEdit);
    return () => {
      window.removeEventListener(SCOUT_EVENTS.newApplication, onNew);
      window.removeEventListener(SCOUT_EVENTS.editApplication, onEdit);
    };
  }, []);

  function set<K extends keyof GigInput>(key: K, value: GigInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function submit() {
    if (!form.client.trim() || !form.gigTitle.trim()) {
      toast.error("Client and gig title are required.");
      return;
    }
    startTransition(async () => {
      try {
        if (mode === "edit" && editId) {
          await updateApplication(editId, form);
          toast.success(`Updated ${form.client}`);
        } else {
          await createApplication(form);
          toast.success(`Added ${form.client}`);
        }
        setOpen(false);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Something went wrong.");
      }
    });
  }

  const busy = pending || loading;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        showCloseButton={!busy}
        className="w-full gap-0 p-0 sm:max-w-md md:max-w-lg"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      >
        <SheetHeader className="border-b border-hairline px-5 py-4">
          <SheetTitle className="text-base">
            {mode === "edit" ? "Edit gig" : "New gig"}
          </SheetTitle>
          <SheetDescription className="text-xs text-ink-3">
            {mode === "edit"
              ? "Update the details and log the change."
              : "Client and gig title are all you need — the rest is optional."}
          </SheetDescription>
        </SheetHeader>

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-ink-3">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <Field label="Client" required>
              <Input
                value={form.client}
                onChange={(e) => set("client", e.target.value)}
                placeholder="e.g. Nordic Skincare"
                autoFocus
              />
            </Field>
            <Field label="Gig title" required>
              <Input
                value={form.gigTitle}
                onChange={(e) => set("gigTitle", e.target.value)}
                placeholder="e.g. Shopify Plus rebuild"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Platform">
                <NativeSelect value={form.platform} onChange={(v) => set("platform", v)}>
                  {PLATFORMS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Status">
                <NativeSelect value={form.status} onChange={(v) => set("status", v)}>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_META[s].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Fit score" hint="0–100 · band auto-derived">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={form.fitScore ?? ""}
                    onChange={(e) =>
                      set("fitScore", e.target.value === "" ? null : Number(e.target.value))
                    }
                    placeholder="—"
                  />
                  <FitChip score={form.fitScore} />
                </div>
              </Field>
              <Field label="Budget fit">
                <NativeSelect value={form.budgetFit} onChange={(v) => set("budgetFit", v)}>
                  {(Object.keys(BUDGET_FIT_META) as BudgetFit[]).map((k) => (
                    <option key={k} value={k}>
                      {BUDGET_FIT_META[k].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Location">
                <Input
                  value={form.location ?? ""}
                  onChange={(e) => set("location", e.target.value)}
                  placeholder="Berlin / Remote"
                />
              </Field>
              <Field label="Engagement">
                <NativeSelect
                  value={form.engagement ?? ""}
                  onChange={(v) => set("engagement", v)}
                >
                  <option value="">—</option>
                  {ENGAGEMENTS.map((m) => (
                    <option key={m} value={m}>
                      {ENGAGEMENT_META[m].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Scope">
                <NativeSelect
                  value={form.scope ?? ""}
                  onChange={(v) => set("scope", v)}
                >
                  <option value="">—</option>
                  {SCOPES.map((s) => (
                    <option key={s} value={s}>
                      {SCOPE_META[s].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Budget">
                <Input
                  value={form.budget ?? ""}
                  onChange={(e) => set("budget", e.target.value)}
                  placeholder="$3–5k / $70·hr"
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Rate type">
                <NativeSelect
                  value={form.rateType ?? ""}
                  onChange={(v) => set("rateType", v)}
                >
                  <option value="">—</option>
                  {RATE_TYPES.map((r) => (
                    <option key={r} value={r}>
                      {RATE_TYPE_META[r].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Value ($)" hint="agreed / expected">
                <Input
                  type="number"
                  min={0}
                  value={form.valueAmount ?? ""}
                  onChange={(e) =>
                    set("valueAmount", e.target.value === "" ? null : Number(e.target.value))
                  }
                  placeholder="—"
                />
              </Field>
            </div>

            <Field label="Proposal URL">
              <Input
                value={form.proposalUrl ?? ""}
                onChange={(e) => set("proposalUrl", e.target.value)}
                placeholder="https://…"
              />
            </Field>
            <Field label="Brief URL">
              <Input
                value={form.briefUrl ?? ""}
                onChange={(e) => set("briefUrl", e.target.value)}
                placeholder="https://…"
              />
            </Field>

            <div className="rounded-xl border border-hairline bg-black/[0.02] p-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13px] font-medium text-foreground">Proposal ready</div>
                  <div className="text-[11px] text-ink-3">Proposal drafted, not yet sent</div>
                </div>
                <Switch
                  checked={form.isProposalReady}
                  onCheckedChange={(c) => set("isProposalReady", c)}
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Field label="Pitch variant">
                  <Input
                    list="pitch-variants"
                    value={form.pitchVariant ?? ""}
                    onChange={(e) => set("pitchVariant", e.target.value)}
                    placeholder="build-focused"
                  />
                  <datalist id="pitch-variants">
                    <option value="build-focused" />
                    <option value="design-led" />
                  </datalist>
                </Field>
                <Field label="Proposal PDF">
                  <Input
                    value={form.proposalPdfPath ?? ""}
                    onChange={(e) => set("proposalPdfPath", e.target.value)}
                    placeholder="proposals/nordic.pdf"
                  />
                </Field>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Next action">
                <Input
                  value={form.nextAction ?? ""}
                  onChange={(e) => set("nextAction", e.target.value)}
                  placeholder="Send proposal"
                />
              </Field>
              <Field label="Due">
                <Input
                  type="date"
                  value={form.nextActionDue ?? ""}
                  onChange={(e) => set("nextActionDue", e.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes">
              <Textarea
                value={form.notes ?? ""}
                onChange={(e) => set("notes", e.target.value)}
                placeholder="Context, contacts, why this one matters…"
                rows={3}
              />
            </Field>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-hairline px-5 py-3.5">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={busy}
            className="gap-1.5 border-0 bg-[linear-gradient(180deg,#E2C04F,#D4AF37)] font-semibold text-[#1F2733] shadow-[0_0_0_1px_rgba(184,150,42,0.35)] hover:brightness-110"
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            {mode === "edit" ? "Save changes" : "Add gig"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function cleanPrefill(p: NewGigPrefill): Partial<GigInput> {
  const out: Partial<GigInput> = {};
  if (p.client) out.client = p.client;
  if (p.gigTitle) out.gigTitle = p.gigTitle;
  if (p.platform) out.platform = p.platform;
  if (typeof p.fitScore === "number") out.fitScore = p.fitScore;
  if (p.budgetFit) out.budgetFit = p.budgetFit;
  if (p.briefUrl) out.briefUrl = p.briefUrl;
  if (p.proposalUrl) out.proposalUrl = p.proposalUrl;
  if (p.notes) out.notes = p.notes;
  if (p.status) out.status = p.status;
  if (p.scoutGigId) out.scoutGigId = p.scoutGigId;
  return out;
}
