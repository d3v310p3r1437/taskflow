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
import { EmptyState } from "@/components/shared";
import {
  SERVICE_REQUEST_PRIORITY_LABELS,
  type ServiceRequestPriority,
} from "@/db/schema/service-requests";
import type { RequestReportPriorityRow } from "@/server/actions/service-requests";

const PRIORITY_COLORS: Record<ServiceRequestPriority, string> = {
  urgent: "#ef4444",
  normal: "#6366f1",
  low:    "#94a3b8",
};

interface Props {
  data: RequestReportPriorityRow[];
}

export function RequestPriorityChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Харуулах хүсэлт байхгүй байна."
      />
    );
  }

  const isDark       = mounted && resolvedTheme === "dark";
  const textColor    = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  const chartData = data.map((r) => ({
    name:  SERVICE_REQUEST_PRIORITY_LABELS[r.priority as ServiceRequestPriority] ?? r.priority,
    value: r.count,
    key:   r.priority as ServiceRequestPriority,
  }));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={90}
          paddingAngle={3}
          dataKey="value"
        >
          {chartData.map((entry) => (
            <Cell
              key={entry.key}
              fill={PRIORITY_COLORS[entry.key] ?? "#6366f1"}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(value) => [`${value} ш`, ""]}
        />
        <Legend
          wrapperStyle={{ fontSize: 12, color: textColor, display: "flex", flexWrap: "wrap", justifyContent: "center" }}
          formatter={(value) => value}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
