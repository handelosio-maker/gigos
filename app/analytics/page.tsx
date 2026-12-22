import Link from "next/link";
import {
  DollarSign,
  MessageSquareReply,
  Send,
  Target,
  TriangleAlert,
} from "lucide-react";
import { computeAnalytics } from "@/lib/analytics";
import { analyzeRejections } from "@/lib/analysis/rejections";
import { gigBucketsFor } from "@/lib/buckets";
import { readProfileSafe } from "@/lib/profile";
import { getAllApplications } from "@/lib/queries";
import { RejectionCard } from "@/components/charts/rejection-card";
import { StatTile } from "@/components/stat-tile";
import { ChartCard } from "@/components/charts/chart-card";
import { FunnelChart } from "@/components/charts/funnel-chart";
import { VelocityChart } from "@/components/charts/velocity-chart";
import { FitOutcomeChart } from "@/components/charts/fit-outcome-chart";
import { EarningsChart } from "@/components/charts/earnings-chart";
import { RateBars } from "@/components/charts/rate-bars";
import { SourceTable } from "@/components/charts/source-table";
import { platformLabel } from "@/lib/constants";
import { FitChip } from "@/components/chips";

const OUTCOME_LABEL: Record<string, string> = {
  lost: "Lost",
  no_response: "No reply",
  responded: "Replied",
  won: "Won+",
};

function fmtMoney(v: number | null): string {
  if (v == null) return "—";
  return v >= 1000 ? `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `$${v}`;
}

export default async function AnalyticsPage() {
  const [a, apps] = await Promise.all([computeAnalytics(), getAllApplications()]);
  const rejections = analyzeRejections(apps, gigBucketsFor(readProfileSafe().profile));
  const days = (v: number | null) => (v == null ? "—" : `${v}d`);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
          Insights
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          What actually wins work
        </h1>
      </header>

      {/* Attention banner (§6) — gigs that aged out in Discover before a bid */}
      {a.missed.count > 0 && (
        <section className="mb-6 overflow-hidden rounded-2xl border border-[#C2410C45] bg-card">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#C2410C20]">
              <TriangleAlert className="size-5" style={{ color: "#C2410C" }} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-foreground">
                <span className="tnum" style={{ color: "#C2410C" }}>
                  {a.missed.count} {a.missed.count === 1 ? "gig" : "gigs"}
                </span>{" "}
                expired before you bid
              </p>
              <p className="text-[12px] text-ink-2">
                Never again — that&apos;s what the Action Queue is for.
              </p>
            </div>
          </div>
          <ul className="border-t border-hairline/60">
            {a.missed.apps.map((m) => (
              <li
                key={m.id}
                className="flex items-center gap-3 border-b border-hairline/40 px-4 py-2.5 last:border-0"
              >
                <Link
                  href={`/a/${m.id}`}
                  className="text-[13px] font-medium text-foreground hover:text-accent-hi"
                >
                  {m.client}
                </Link>
                <span className="truncate text-[12px] text-ink-3">{m.role}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  {m.kitWasReady && (
                    <span className="rounded-md bg-[#C2410C20] px-1.5 py-0.5 text-[10px] font-bold text-[#C2410C]">
                      PROPOSAL WAS READY
                    </span>
                  )}
                  <FitChip score={m.fit} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* KPI row (§6) — replied ÷ sent · won ÷ sent · reply latency · won value */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Reply rate"
          value={a.kpi.replyRate == null ? "—" : `${a.kpi.replyRate}%`}
          sub={`${a.kpi.replied} of ${a.kpi.sent} proposals got a client reply`}
          icon={MessageSquareReply}
          accent
        />
        <StatTile
          label="Win rate"
          value={a.kpi.winRate == null ? "—" : `${a.kpi.winRate}%`}
          sub={`${a.kpi.won} won of ${a.kpi.sent} sent`}
          icon={Target}
        />
        <StatTile
          label="Median time to first reply"
          value={days(a.kpi.medianTimeToReply)}
          sub="Proposal → first client reply"
          icon={Send}
        />
        <StatTile
          label="Avg won value"
          value={fmtMoney(a.kpi.avgWonValue)}
          sub={
            a.kpi.ghostRate == null
              ? "Across won gigs with a value"
              : `Ghost rate ${a.kpi.ghostRate}% of sent`
          }
          icon={DollarSign}
          tone={
            a.kpi.ghostRate != null && a.kpi.ghostRate >= 25 ? "#C2410C" : undefined
          }
        />
      </section>

      {/* Charts (§6) */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Win funnel"
          meaning="How far proposals get: sent → replied → in discussion → won → paid."
          table={{
            headers: ["Stage", "Reached", "% of sent"],
            rows: a.funnel.map((f) => [f.stage, f.count, `${f.pctOfSent}%`]),
          }}
        >
          <FunnelChart data={a.funnel} />
        </ChartCard>

        <ChartCard
          title="Weekly velocity"
          meaning={`Proposals sent per ISO week vs your goal of ${a.weeklyGoal}.`}
          table={{
            headers: ["Week", "Sent"],
            rows: a.velocity.map((v) => [v.week + (v.isCurrent ? " (current)" : ""), v.count]),
          }}
        >
          <VelocityChart data={a.velocity} goal={a.weeklyGoal} />
        </ChartCard>

        <ChartCard
          title="Fit score vs outcome"
          meaning="Does higher fit actually win for you? Each dot is one gig."
          table={{
            headers: ["Client", "Fit", "Outcome"],
            rows: a.fitOutcome.map((p) => [p.client, p.fit, OUTCOME_LABEL[p.outcome]]),
          }}
        >
          <FitOutcomeChart data={a.fitOutcome} />
        </ChartCard>

        <ChartCard
          title="Earnings over time"
          meaning="Value won and value paid, by month — the gap is your unbilled tail."
          table={{
            headers: ["Month", "Won", "Paid"],
            rows: a.earnings.map((e) => [e.month, `$${e.won}`, `$${e.paid}`]),
          }}
        >
          <EarningsChart data={a.earnings} />
        </ChartCard>

        <ChartCard
          title="Platform performance"
          meaning="Which channels actually win work — sent, reply rate, win rate."
          className="lg:col-span-2"
          table={{
            headers: ["Platform", "Sent", "Reply rate", "Win rate"],
            rows: a.sources.map((s) => [
              platformLabel(s.platform),
              s.sent,
              `${s.replyRate}%`,
              `${s.winRate}%`,
            ]),
          }}
        >
          <SourceTable data={a.sources} />
        </ChartCard>

        <ChartCard
          title="Budget-band outcomes"
          meaning="Win rate by budget fit (below / in range / above) and by rate type."
          className="lg:col-span-2"
          table={{
            headers: ["Segment", "Sent", "Win rate"],
            rows: [
              ...a.budget.bands.map((b) => [
                b.group,
                b.sent,
                b.winRate == null ? "n/a" : `${b.winRate}%`,
              ]),
              ...a.budget.rateTypes.map((r) => [
                r.group,
                r.sent,
                r.winRate == null ? "n/a" : `${r.winRate}%`,
              ]),
            ],
          }}
        >
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                By budget fit
              </h3>
              <RateBars
                data={a.budget.bands.map((b) => ({
                  label: b.group,
                  rate: b.winRate,
                  sent: b.sent,
                }))}
              />
            </div>
            <div>
              <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                By rate type
              </h3>
              <RateBars
                data={a.budget.rateTypes.map((r) => ({
                  label: r.group,
                  rate: r.winRate,
                  sent: r.sent,
                }))}
              />
            </div>
          </div>
        </ChartCard>

        {/* §6 — deterministic loss & ghost breakdown + Mac-only narration */}
        <div className="lg:col-span-2">
          <RejectionCard analysis={rejections} />
        </div>
      </div>
    </div>
  );
}
