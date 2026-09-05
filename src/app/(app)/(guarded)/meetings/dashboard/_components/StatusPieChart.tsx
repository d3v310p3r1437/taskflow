"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { MeetingDashboardData } from "@/server/actions/meetings";

const STATUS_COLORS: Record<string, string> = {
  assigned:  "#94a3b8",
  submitted: "#3b82f6",
  evaluated: "#22c55e",
};

interface Props {
  data: MeetingDashboardData["statusBreakdown"];
}

export function StatusPieChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const total = data.reduce((s, d) => s + d.count, 0);

  if (total === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">Өгөгдөл байхгүй.</p>
    );
  }

  const isDark = mounted && resolvedTheme === "dark";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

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
              fill={STATUS_COLORS[entry.status] ?? "#94a3b8"}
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
            <span style={{ fontSize: 12, color: isDark ? "#94a3b8" : "#64748b" }}>
              {value}
            </span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
