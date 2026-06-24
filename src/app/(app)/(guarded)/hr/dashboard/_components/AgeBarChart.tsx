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
  LabelList,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { EmptyState } from "@/components/shared";

interface Props {
  data: { label: string; count: number }[];
}

const AGE_COLORS = ["#818cf8", "#6366f1", "#4f46e5", "#4338ca"];

export function AgeBarChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const hasData = data.some((d) => d.count > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Шүүлтэд тохирох ажилтан олдсонгүй." />;
  }

  const total = data.reduce((s, d) => s + d.count, 0);
  const isDark = mounted && resolvedTheme === "dark";
  const gridColor  = isDark ? "#334155" : "#e2e8f0";
  const textColor  = isDark ? "#94a3b8" : "#64748b";
  const boldColor  = isDark ? "#e2e8f0" : "#1e293b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 36, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="label"
          tick={{ fill: textColor, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a" }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
          cursor={{ fill: isDark ? "#334155" : "#f1f5f9" }}
          formatter={(value) => {
            const n = Number(value ?? 0);
            const pct = total > 0 ? ((n / total) * 100).toFixed(1) : "0.0";
            return [`${n} (${pct}%)`, "Ажилтан"];
          }}
        />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={52}>
          {data.map((_, i) => (
            <Cell key={i} fill={AGE_COLORS[i % AGE_COLORS.length]} />
          ))}

          {/* Баарны дээд хэсэгт тоо + хувь */}
          <LabelList
            dataKey="count"
            position="top"
            content={(props) => {
              const { x, y, width, value } = props as {
                x?: number; y?: number; width?: number; value?: number;
              };
              const n = Number(value ?? 0);
              if (n === 0) return null;
              const pct = total > 0 ? ((n / total) * 100).toFixed(1) : "0.0";
              const cx = (x ?? 0) + (width ?? 0) / 2;
              const top = (y ?? 0);
              return (
                <g>
                  <text
                    x={cx}
                    y={top - 14}
                    textAnchor="middle"
                    fontSize={13}
                    fontWeight={700}
                    fill={boldColor}
                  >
                    {n}
                  </text>
                  <text
                    x={cx}
                    y={top - 2}
                    textAnchor="middle"
                    fontSize={10}
                    fill={textColor}
                  >
                    {pct}%
                  </text>
                </g>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
