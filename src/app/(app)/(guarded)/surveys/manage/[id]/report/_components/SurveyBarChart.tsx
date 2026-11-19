"use client";

import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";

export type SurveyChartRow = { label: string; count: number };

interface Props {
  data: SurveyChartRow[];
  color?: string;
}

// Асуултын хариултын тархалт — баганан график (theme-aware). Судалгаа тул нэг өнгө.
export function SurveyBarChart({ data, color = "hsl(var(--chart-8))" }: Props) {

  const gridColor ="hsl(var(--border))";
  const textColor ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;
  const cursorFill ="hsl(var(--muted))";

  const height = Math.max(180, data.length * 44 + 40);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
        <XAxis
          type="number"
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={140}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: cursorFill }}
          formatter={(value) => [`${value} хариулт`, "Тоо"]}
        />
        <Bar dataKey="count" radius={[0, 3, 3, 0]} maxBarSize={28}>
          {data.map((_, i) => <Cell key={i} fill={color} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
