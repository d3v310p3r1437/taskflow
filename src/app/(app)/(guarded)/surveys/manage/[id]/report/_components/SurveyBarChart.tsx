"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from "recharts";

export type SurveyChartRow = { label: string; count: number };

interface Props {
  data: SurveyChartRow[];
  color?: string;
}

// Асуултын хариултын тархалт — баганан график (theme-aware). Судалгаа тул нэг өнгө.
export function SurveyBarChart({ data, color = "#6366f1" }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark    = mounted && resolvedTheme === "dark";
  const gridColor = isDark ? "#334155" : "#e2e8f0";
  const textColor = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9", borderRadius: 8, padding: "8px 12px" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a", borderRadius: 8, padding: "8px 12px" };
  const cursorFill = isDark ? "#334155" : "#f1f5f9";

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
