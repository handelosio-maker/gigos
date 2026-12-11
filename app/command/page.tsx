import Link from "next/link";
import { isSameWeek } from "date-fns";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  DollarSign,
  Target,
  Zap,
} from "lucide-react";
import { getAllApplications, getRecentActivities, getSyncStatus } from "@/lib/queries";
import { buildActionQueue } from "@/lib/action-queue";
import { ACTIVE_STATUSES, WEEKLY_GOAL, type Status } from "@/lib/constants";
import { StatTile } from "@/components/stat-tile";
import { ActionQueue } from "@/components/action-queue";
import { ActivityIcon } from "@/components/activity-icon";
import { SyncButton } from "@/components/proposal-review";
import { CheckPostingsButton } from "@/components/check-postings-button";
import { fmtRelative } from "@/lib/format";

export default async function CommandPage() {
  const [apps, recent, sync] = await Promise.all([
    getAllApplications(),
    getRecentActivities(8),
    getSyncStatus(),
  ]);
  const queue = buildActionQueue(apps);
  const now = new Date();

  const applied = apps.filter((a) => a.proposalSentAt);
  const responded = applied.filter((a) => a.firstResponseAt);
  const wonPlus = apps.filter((a) => ["won", "in_progress", "delivered", "paid"].includes(a.status));
  const active = apps.filter((a) => ACTIVE_STATUSES.includes(a.status as Status));
  const thisWeek = applied.filter(
    (a) => a.proposalSentAt && isSameWeek(a.proposalSentAt, now, { weekStartsOn: 1 }),
  );

  const winRate = applied.length
    ? Math.round((wonPlus.length / applied.length) * 100)
    : 0;
  const pipelineValue = active.reduce((sum, a) => sum + (a.valueAmount ?? 0), 0);
  const fmtValue =
    pipelineValue >= 1000
      ? `$${(pipelineValue / 1000).toFixed(pipelineValue % 1000 === 0 ? 0 : 1)}k`
      : `$${pipelineValue}`;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
          Command
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          Your freelance pipeline at a glance
        </h1>
      </header>

      {/* Stat tiles */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Active gigs"
          value={active.length}
          sub="In the live pipeline"
          icon={Activity}
          accent
        />
        <StatTile
          label="Win rate"
          value={`${winRate}%`}
          sub={`${wonPlus.length} won of ${applied.length} sent`}
          icon={Target}
          tone={wonPlus.length > 0 ? "#2E9E6A" : "#6B7686"}
        />
        <StatTile
          label="Pipeline value"
          value={fmtValue}
          sub={`Across ${active.length} active gig${active.length === 1 ? "" : "s"}`}
          icon={DollarSign}
          tone={pipelineValue > 0 ? "#2E9E6A" : "#6B7686"}
        />
        <StatTile
          label="This week"
          value={thisWeek.length}
          sub={`Goal ${WEEKLY_GOAL} proposals/week`}
          tone={
            thisWeek.length >= WEEKLY_GOAL
              ? "#2E9E6A"
              : thisWeek.length === 0
                ? "#C2410C"
                : "#B8962A"
          }
        />
      </section>

      {/* Action Queue — the hero */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Zap className="size-4 text-accent-hi" />
            Action Queue
            {queue.length > 0 && (
              <span className="tnum rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-accent-hi">
                {queue.length}
              </span>
            )}
          </h2>
          <Link
            href="/pipeline"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-2 transition-colors hover:text-foreground"
          >
            Open board <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <ActionQueue items={queue} />

        {/* Email-sync status strip (JOBDASH-002 P4) */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-hairline bg-card px-4 py-3">
          <span
            className={`size-1.5 shrink-0 rounded-full ${sync.pending > 0 ? "bg-[#B8962A] shadow-[0_0_8px_1px_#B8962A66]" : "bg-[#2E9E6A] shadow-[0_0_8px_1px_#2E9E6A66]"}`}
          />
          <p className="min-w-0 flex-1 truncate text-[12px] text-ink-2">
            <span className="font-semibold text-foreground">Client inbox</span>
            <span className="tnum">
              {" "}
              — {sync.lastRunAt ? `last run ${fmtRelative(sync.lastRunAt)}` : "never run"}
            </span>
            {sync.pending > 0 && (
              <Link href="/inbox-sync" className="font-semibold text-accent-hi hover:underline">
                {" "}
                · {sync.pending} proposal{sync.pending === 1 ? "" : "s"} to review
              </Link>
            )}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <CheckPostingsButton compact />
            <SyncButton compact />
          </div>
        </div>
      </section>

      {/* Recent activity strip */}
      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Recent activity</h2>
        <div className="overflow-hidden rounded-2xl border border-hairline bg-card">
          {recent.length === 0 ? (
            <p className="px-5 py-6 text-[12px] text-ink-3">
              No activity yet — everything you log lands here.
            </p>
          ) : (
            <ul>
              {recent.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 border-b border-hairline/60 px-4 py-2.5 last:border-0"
                >
                  <ActivityIcon type={r.type} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-foreground">
                      <Link
                        href={`/a/${r.gigId}`}
                        className="font-semibold hover:text-accent-hi"
                      >
                        {r.client}
                      </Link>
                      <span className="text-ink-2"> — {r.title}</span>
                    </p>
                  </div>
                  <span className="tnum shrink-0 text-[11px] text-ink-3">
                    {fmtRelative(r.occurredAt)}
                  </span>
                  <Link
                    href={`/a/${r.gigId}`}
                    aria-label={`Open ${r.client}`}
                    className="grid size-6 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-black/[0.05] hover:text-foreground"
                  >
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
