"use client";

import { useState, useEffect } from "react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";
import {
  SERVICE_REQUEST_PRIORITY_LABELS,
  type ServiceRequestPriority,
} from "@/db/schema/service-requests";
import type { RequestReportPriorityRow } from "@/server/actions/service-requests";

const PRIORITY_COLORS: Record<ServiceRequestPriority, string> = {
  urgent: "hsl(var(--danger))",
  normal: "hsl(var(--chart-8))",
  low:    "hsl(var(--muted-foreground))",
};

interface Props {
  data: RequestReportPriorityRow[];
}

export function RequestPriorityChart({ data }: Props) {

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Харуулах хүсэлт байхгүй байна."
      />
    );
  }

  const textColor    ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
              fill={PRIORITY_COLORS[entry.key] ?? "hsl(var(--chart-8))"}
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
