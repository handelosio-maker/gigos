"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AXIS_TICK, ChartTooltip, GRID_STROKE } from "./common";

interface Row {
  month: string;
  won: number;
  paid: number;
}

const WON_COLOR = "#2E9E6A";
const PAID_COLOR = "#D4AF37";

function fmtMoney(v: number): string {
  return v >= 1000 ? `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `$${v}`;
}

/**
 * Earnings over time (GIGOS-001 §6) — value won and value paid, by month.
 * Two grouped bars per month; the gap between them is your unbilled tail.
 */
export function EarningsChart({ data }: { data: Row[] }) {
  return (
    <div className="h-[200px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -8, right: 8, top: 12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} strokeDasharray="3 4" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tick={AXIS_TICK} />
          <YAxis
            tickFormatter={fmtMoney}
            tickLine={false}
            axisLine={false}
            tick={AXIS_TICK}
            width={52}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.03)" }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as Row | undefined;
              return (
                <ChartTooltip
                  active={active}
                  label={d?.month}
                  rows={
                    d
                      ? [
                          { name: "Won", value: fmtMoney(d.won), color: WON_COLOR },
                          { name: "Paid", value: fmtMoney(d.paid), color: PAID_COLOR },
                        ]
                      : []
                  }
                />
              );
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: 11 }}
            formatter={(value: string) => (
              <span style={{ color: "#6B7686" }}>{value === "won" ? "Won" : "Paid"}</span>
            )}
          />
          <Bar dataKey="won" fill={WON_COLOR} barSize={16} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="paid" fill={PAID_COLOR} barSize={16} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
