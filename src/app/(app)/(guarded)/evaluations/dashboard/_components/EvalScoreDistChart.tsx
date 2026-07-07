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
  Cell,
  LabelList,
  ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";
import type { EvalDashboardData } from "@/server/actions/performance-evaluations";

const BUCKET_COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#10b981"];

export function EvalScoreDistChart({
  scoreDistribution,
}: {
  scoreDistribution: EvalDashboardData["scoreDistribution"];
}) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const hasData = scoreDistribution.some((d) => d.count > 0);
  if (!hasData) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Дууссан үнэлгээ байхгүй."
      />
    );
  }

  const isDark       = mounted && resolvedTheme === "dark";
  const gridColor    = isDark ? "#334155" : "#e2e8f0";
  const textColor    = isDark ? "#94a3b8" : "#64748b";
  const boldColor    = isDark ? "#e2e8f0" : "#1e293b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart
        data={scoreDistribution}
        margin={{ top: 24, right: 8, left: -16, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="label"
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a" }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
          cursor={{ fill: isDark ? "#334155" : "#f1f5f9" }}
          formatter={(value) => [`${value}`, "Үнэлгээ"]}
        />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={52}>
          {scoreDistribution.map((_, i) => (
            <Cell key={i} fill={BUCKET_COLORS[i % BUCKET_COLORS.length]} />
          ))}
          <LabelList
            dataKey="count"
            position="top"
            content={(props) => {
              const { x, y, width, value } = props as {
                x?: number; y?: number; width?: number; value?: number;
              };
              const n = Number(value ?? 0);
              if (n === 0) return null;
              return (
                <text
                  x={(x ?? 0) + (width ?? 0) / 2}
                  y={(y ?? 0) - 4}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill={boldColor}
                >
                  {n}
                </text>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
