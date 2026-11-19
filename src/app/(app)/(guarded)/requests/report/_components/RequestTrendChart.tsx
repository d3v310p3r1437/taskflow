"use client";

import { useState, useEffect } from "react";
import {
  BarChart,
  Bar,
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
import type { RequestReportMonthRow } from "@/server/actions/service-requests";

interface Props {
  data: RequestReportMonthRow[];
}

export function RequestTrendChart({ data }: Props) {
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Хүсэлт бүртгэгдээгүй тул тайлан харуулах боломжгүй."
      />
    );
  }

  const gridColor    ="hsl(var(--border))";
  const textColor    ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="month"
          tick={{ fill: textColor, fontSize: isMobile ? 10 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={isMobile ? "preserveStartEnd" : 0}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color:"hsl(var(--popover-foreground))", fontWeight: 600 }}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
        />
        <Legend
          wrapperStyle={{ fontSize: 12, color: textColor, display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) =>
            value === "receivedCount"
              ? "Ирсэн"
              : value === "completedCount"
              ? "Гүйцэтгэсэн"
              : "Татгалзсан"
          }
        />
        <Bar dataKey="receivedCount"  fill="hsl(var(--chart-8))" radius={[3, 3, 0, 0]} maxBarSize={32} />
        <Bar dataKey="completedCount" fill="hsl(var(--success))" radius={[3, 3, 0, 0]} maxBarSize={32} />
        <Bar dataKey="rejectedCount"  fill="hsl(var(--danger))" radius={[3, 3, 0, 0]} maxBarSize={32} />
      </BarChart>
    </ResponsiveContainer>
  );
}
