"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
} from "recharts";
import type { DayStat } from "@/server/actions/daily-briefing";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface Props {
  data: DayStat[];
}

function barColor(pct: number): string {
  if (pct >= 80) return "#22c55e";
  if (pct >= 50) return "#f59e0b";
  return "#ef4444";
}

function fmtLabel(d: string): string {
  const [, m, day] = d.split("-");
  return `${parseInt(m)}/${parseInt(day)}`;
}

export function DailyRateChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Өгөгдөл байхгүй.
      </p>
    );
  }

  const isDark       = mounted && resolvedTheme === "dark";
  const gridColor    = isDark ? "#334155" : "#e2e8f0";
  const textColor    = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  // Skip some X labels when many dates — mobile-д цөөн шошго (7) багтахаар,
  // desktop-д хуучин тохиргоо (15) хэвээр.
  const targetLabels = isMobile ? 7 : 15;
  const skipThreshold = isMobile ? 10 : 21;
  const tickInterval = data.length > skipThreshold ? Math.ceil(data.length / targetLabels) - 1 : 0;

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="date"
          tickFormatter={fmtLabel}
          tick={{ fill: textColor, fontSize: isMobile ? 10 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={tickInterval}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => `${v}%`}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a", fontWeight: 600 }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
          cursor={{ fill: isDark ? "#1e293b" : "#f8fafc" }}
          labelFormatter={(label) => {
            const [y, m, d] = (label as string).split("-");
            return `${y}/${m}/${d}`;
          }}
          formatter={(_value, _name, props) => {
            const stat = props.payload as DayStat;
            return [`${stat.acked} / ${stat.total} (${stat.pct}%)`, "Танилцсан"];
          }}
        />
        <ReferenceLine
          y={100}
          stroke={isDark ? "#475569" : "#cbd5e1"}
          strokeDasharray="4 2"
        />
        <Bar dataKey="pct" radius={[3, 3, 0, 0]} maxBarSize={44}>
          {data.map((entry, i) => (
            <Cell key={i} fill={barColor(entry.pct)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
