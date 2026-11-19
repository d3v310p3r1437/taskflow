"use client";

import { useState, useEffect } from "react";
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
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import type { DayStat } from "@/server/actions/daily-briefing";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface Props {
  data: DayStat[];
}

function barColor(pct: number): string {
  if (pct >= 80) return "hsl(var(--success))";
  if (pct >= 50) return "hsl(var(--warning))";
  return "hsl(var(--danger))";
}

function fmtLabel(d: string): string {
  const [, m, day] = d.split("-");
  return `${parseInt(m)}/${parseInt(day)}`;
}

export function DailyRateChart({ data }: Props) {
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Өгөгдөл байхгүй.
      </p>
    );
  }

  const gridColor    ="hsl(var(--border))";
  const textColor    ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
          labelStyle={{ color:"hsl(var(--popover-foreground))", fontWeight: 600 }}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
          cursor={{ fill:"hsl(var(--muted))"}}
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
          stroke={"hsl(var(--border))"}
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
