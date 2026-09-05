"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { MyEvaluationItem } from "@/server/actions/performance-evaluations";

export function MyEvalTrendChart({ evals }: { evals: MyEvaluationItem[] }) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  const chartData = evals
    .filter((e) => e.finalScore != null || e.selfScore != null)
    .map((e) => ({
      periodLabel:  e.periodLabel,
      finalScore:   e.finalScore,
      selfScore:    e.selfScore,
    }))
    .reverse();

  if (chartData.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Дууссан үнэлгээ байхгүй тул чиг хандлага харуулах боломжгүй."
      />
    );
  }

  const isDark       = mounted && resolvedTheme === "dark";
  const gridColor    = isDark ? "#334155" : "#e2e8f0";
  const textColor    = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={chartData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="periodLabel"
          tick={{ fill: textColor, fontSize: isMobile ? 10 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={isMobile ? "preserveStartEnd" : 0}
        />
        <YAxis
          domain={[0, 100]}
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a", fontWeight: 600 }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
          formatter={(value) => (value != null ? [`${value}`, ""] : ["—", ""])}
        />
        <Legend
          wrapperStyle={{ fontSize: 12, color: textColor, display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) =>
            value === "finalScore" ? "Эцсийн оноо" : "Өөрийн оноо"
          }
        />
        <Line
          type="monotone"
          dataKey="finalScore"
          stroke="#6366f1"
          strokeWidth={2}
          dot={{ fill: "#6366f1", r: 4 }}
          connectNulls
        />
        <Line
          type="monotone"
          dataKey="selfScore"
          stroke="#f59e0b"
          strokeWidth={2}
          strokeDasharray="5 3"
          dot={{ fill: "#f59e0b", r: 4 }}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
