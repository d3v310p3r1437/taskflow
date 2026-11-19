"use client";

import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { QuizResultChartRow } from "@/server/actions/quiz-report";

function shortTitle(title: string): string {
  return title.length <= 10 ? title : title.slice(0, 9) + "…";
}

interface Props {
  data: QuizResultChartRow[];
}

export function QuizResultChart({ data }: Props) {
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Энгийн тест өгөгдөөгүй тул харуулах боломжгүй."
      />
    );
  }

  const gridColor ="hsl(var(--border))";
  const textColor ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;
  const cursorFill ="hsl(var(--muted))";

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="title"
          tickFormatter={isMobile ? shortTitle : undefined}
          tick={{ fill: textColor, fontSize: isMobile ? 9 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={0}
          angle={isMobile ? -60 : -15}
          textAnchor="end"
          height={isMobile ? 70 : 50}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color:"hsl(var(--popover-foreground))", fontWeight: 600 }}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
          cursor={{ fill: cursorFill }}
          formatter={(value, name) => [`${value}%`, name === "avgScorePct" ? "Дундаж %" : "Тэнцсэн хувь"]}
        />
        <Legend
          wrapperStyle={{ fontSize: 12, color: textColor, display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) => (value === "avgScorePct" ? "Дундаж %" : "Тэнцсэн хувь")}
        />
        <Bar dataKey="avgScorePct" fill="hsl(var(--chart-8))" radius={[3, 3, 0, 0]} maxBarSize={32} />
        <Bar dataKey="passRate"    fill="hsl(var(--success))" radius={[3, 3, 0, 0]} maxBarSize={32} />
      </BarChart>
    </ResponsiveContainer>
  );
}
