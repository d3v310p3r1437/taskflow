"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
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
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">Өгөгдөл байхгүй.</p>
    );
  }

  const isDark = mounted && resolvedTheme === "dark";
  const gridColor    = isDark ? "#334155" : "#e2e8f0";
  const textColor    = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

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
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a", fontWeight: 600 }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
        />
        <Legend
          iconSize={8}
          wrapperStyle={{ display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) => (
            <span style={{ fontSize: 12, color: isDark ? "#94a3b8" : "#64748b" }}>
              {value === "meetingCount" ? "Хурлын тоо" : "Дундаж оноо"}
            </span>
          )}
        />
        <Bar
          yAxisId="left"
          dataKey="meetingCount"
          name="meetingCount"
          fill="#6366f1"
          radius={[3, 3, 0, 0]}
          maxBarSize={40}
        />
        <Line
          yAxisId="right"
          dataKey="avgScore"
          name="avgScore"
          stroke="#f59e0b"
          strokeWidth={2}
          dot={{ r: 3, fill: "#f59e0b" }}
          activeDot={{ r: 5 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
