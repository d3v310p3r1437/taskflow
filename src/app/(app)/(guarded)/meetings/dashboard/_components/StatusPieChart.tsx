"use client";

import { useState, useEffect } from "react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import type { MeetingDashboardData } from "@/server/actions/meetings";

const STATUS_COLORS: Record<string, string> = {
  assigned:  "hsl(var(--muted-foreground))",
  submitted: "hsl(var(--chart-1))",
  evaluated: "hsl(var(--success))",
};

interface Props {
  data: MeetingDashboardData["statusBreakdown"];
}

export function StatusPieChart({ data }: Props) {

  const total = data.reduce((s, d) => s + d.count, 0);

  if (total === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">Өгөгдөл байхгүй.</p>
    );
  }

  const tooltipStyle = CHART_TOOLTIP_STYLE;

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={data}
          dataKey="count"
          nameKey="label"
          cx="50%"
          cy="50%"
          outerRadius={80}
          innerRadius={44}
          paddingAngle={2}
        >
          {data.map((entry) => (
            <Cell
              key={entry.status}
              fill={STATUS_COLORS[entry.status] ?? "hsl(var(--muted-foreground))"}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={tooltipStyle}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          formatter={(value: any, name: any) => {
            const n = Number(value ?? 0);
            return [`${n} (${total > 0 ? Math.round((n / total) * 100) : 0}%)`, name];
          }}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) => (
            <span style={{ fontSize: 12, color:"hsl(var(--muted-foreground))"}}>
              {value}
            </span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
