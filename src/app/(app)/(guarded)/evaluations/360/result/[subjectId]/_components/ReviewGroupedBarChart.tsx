"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";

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
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark    = mounted && resolvedTheme === "dark";
  const gridColor = isDark ? "#334155" : "#e2e8f0";
  const textColor = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9", borderRadius: 8, padding: "8px 12px" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a", borderRadius: 8, padding: "8px 12px" };
  const cursorFill = isDark ? "#33415533" : "#f1f5f933";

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
