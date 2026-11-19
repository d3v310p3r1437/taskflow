"use client";

import { useState, useEffect } from "react";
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
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { MyEvaluationItem } from "@/server/actions/performance-evaluations";

export function MyEvalTrendChart({ evals }: { evals: MyEvaluationItem[] }) {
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

  const gridColor    ="hsl(var(--border))";
  const textColor    ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
          labelStyle={{ color:"hsl(var(--popover-foreground))", fontWeight: 600 }}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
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
          stroke="hsl(var(--chart-8))"
          strokeWidth={2}
          dot={{ fill: "hsl(var(--chart-8))", r: 4 }}
          connectNulls
        />
        <Line
          type="monotone"
          dataKey="selfScore"
          stroke="hsl(var(--warning))"
          strokeWidth={2}
          strokeDasharray="5 3"
          dot={{ fill: "hsl(var(--warning))", r: 4 }}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
