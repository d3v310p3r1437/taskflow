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
  LabelList,
  ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";

export type ChildAgeGroupData = {
  label: string;
  male: number;
  female: number;
};

// Дизайн токен (Tailwind v4 палитрын CSS хувьсагч) — inline hex ашиглахгүй.
const MALE_COLOR   = "var(--color-blue-500)";
const FEMALE_COLOR = "var(--color-rose-500)";

// LabelList content — сегментийн доторх тоо (0 бол нуух)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function segmentLabel(props: any) {
  const { x, y, width, height, value } = props as {
    x?: number; y?: number; width?: number; height?: number; value?: number;
  };
  const n = Number(value ?? 0);
  if (n === 0) return null;
  return (
    <text
      x={(x ?? 0) + (width ?? 0) / 2}
      y={(y ?? 0) + (height ?? 0) / 2}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={11}
      fontWeight={600}
      fill="#ffffff"
    >
      {n}
    </text>
  );
}

export function ChildrenAgeBarChart({ data }: { data: ChildAgeGroupData[] }) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const hasData = data.some(d => d.male > 0 || d.female > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Насанд хүрээгүй хүүхэд байхгүй." />;
  }

  const isDark = mounted && resolvedTheme === "dark";
  const gridColor    = isDark ? "#334155" : "#e2e8f0";
  const textColor    = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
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
        />
        <Legend
          formatter={(value: string) => value === "male" ? "Эрэгтэй" : "Эмэгтэй"}
          wrapperStyle={{ fontSize: 12, color: textColor, paddingTop: 8, display: "flex", flexWrap: "wrap", justifyContent: "center" }}
        />
        {/* Хүйсээр стек: нэг баганад эрэгтэй/эмэгтэй давхарлагдана. Дээд сегментэд л дугуй өнцөг.
            Тоон утга сегмент дотор ил харагдана (0-ыг нуух). */}
        <Bar dataKey="male"   name="male"   stackId="gender" fill={MALE_COLOR}   maxBarSize={44}>
          <LabelList dataKey="male" content={segmentLabel} />
        </Bar>
        <Bar dataKey="female" name="female" stackId="gender" fill={FEMALE_COLOR} radius={[3, 3, 0, 0]} maxBarSize={44}>
          <LabelList dataKey="female" content={segmentLabel} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
