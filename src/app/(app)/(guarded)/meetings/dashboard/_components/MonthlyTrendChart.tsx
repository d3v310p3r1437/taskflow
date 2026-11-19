"use client";

import { useState, useEffect } from "react";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import type { MeetingDashboardData } from "@/server/actions/meetings";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface Props {
  data: MeetingDashboardData["monthlyTrend"];
}

function fmtMonth(month: string): string {
  const [y, m] = month.split("-");
  return `${y}/${m}`;
}

export function MonthlyTrendChart({ data }: Props) {
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">Өгөгдөл байхгүй.</p>
    );
  }

  const gridColor    ="hsl(var(--border))";
  const textColor    ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

  const chartData = data.map((d) => ({
    month:        fmtMonth(d.month),
    meetingCount: d.meetingCount,
    avgScore:     d.avgScore ?? 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={chartData} margin={{ top: 8, right: 24, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="month"
          tick={{ fill: textColor, fontSize: isMobile ? 10 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={isMobile ? "preserveStartEnd" : 0}
        />
        <YAxis
          yAxisId="left"
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          yAxisId="right"
          orientation="right"
          domain={[0, 100]}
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
          iconSize={8}
          wrapperStyle={{ display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) => (
            <span style={{ fontSize: 12, color:"hsl(var(--muted-foreground))"}}>
              {value === "meetingCount" ? "Хурлын тоо" : "Дундаж оноо"}
            </span>
          )}
        />
        <Bar
          yAxisId="left"
          dataKey="meetingCount"
          name="meetingCount"
          fill="hsl(var(--chart-8))"
          radius={[3, 3, 0, 0]}
          maxBarSize={40}
        />
        <Line
          yAxisId="right"
          dataKey="avgScore"
          name="avgScore"
          stroke="hsl(var(--warning))"
          strokeWidth={2}
          dot={{ r: 3, fill: "hsl(var(--warning))" }}
          activeDot={{ r: 5 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
