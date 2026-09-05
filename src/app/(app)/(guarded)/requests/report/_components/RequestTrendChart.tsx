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
  Legend,
  ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { RequestReportMonthRow } from "@/server/actions/service-requests";

interface Props {
  data: RequestReportMonthRow[];
}

export function RequestTrendChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Хүсэлт бүртгэгдээгүй тул тайлан харуулах боломжгүй."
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
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a", fontWeight: 600 }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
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
        <Bar dataKey="receivedCount"  fill="#6366f1" radius={[3, 3, 0, 0]} maxBarSize={32} />
        <Bar dataKey="completedCount" fill="#22c55e" radius={[3, 3, 0, 0]} maxBarSize={32} />
        <Bar dataKey="rejectedCount"  fill="#ef4444" radius={[3, 3, 0, 0]} maxBarSize={32} />
      </BarChart>
    </ResponsiveContainer>
  );
}
