"use client";

import { useState, useEffect } from "react";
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
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";
import type { EvalDashboardData } from "@/server/actions/performance-evaluations";

const BUCKET_COLORS = ["hsl(var(--danger))", "hsl(var(--chart-7))", "hsl(var(--warning))", "hsl(var(--success))", "hsl(var(--chart-2))"];

export function EvalScoreDistChart({
  scoreDistribution,
}: {
  scoreDistribution: EvalDashboardData["scoreDistribution"];
}) {

  const hasData = scoreDistribution.some((d) => d.count > 0);
  if (!hasData) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Дууссан үнэлгээ байхгүй."
      />
    );
  }

  const gridColor    ="hsl(var(--border))";
  const textColor    ="hsl(var(--muted-foreground))";
  const boldColor    ="hsl(var(--popover-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
          labelStyle={{ color:"hsl(var(--popover-foreground))"}}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
          cursor={{ fill:"hsl(var(--muted))"}}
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
