"use client";

import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";

export type ReviewChartSeries = { key: string; label: string; color: string };
export type ReviewChartRow = Record<string, string | number | null>;

interface Props {
  data:   ReviewChartRow[];
  series: ReviewChartSeries[];
  max:    number;
}

// Ур чадвар бүрээр бүлгийн дундаж — бүлэг тус бүр өнгөт багана (theme-aware).
// Recharts inline hex өнгө (hsl(var()) БИШ — CSS var raw SVG-д найдваргүй).
export function ReviewGroupedBarChart({ data, series, max }: Props) {

  const gridColor ="hsl(var(--border))";
  const textColor ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;
  const cursorFill ="hsl(var(--foreground) / 0.2)";

  const height = Math.max(240, data.length * (series.length * 22 + 34) + 48);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }} barCategoryGap="24%">
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
        <XAxis
          type="number"
          domain={[0, max]}
          allowDecimals
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={150}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: cursorFill }} />
        <Legend wrapperStyle={{ fontSize: 12, display: "flex", flexWrap: "wrap", justifyContent: "center" }} />
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[0, 3, 3, 0]} maxBarSize={18} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
