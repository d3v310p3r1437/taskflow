"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { QuizCategoryRow } from "@/server/actions/quiz-report";

interface Props {
  data: QuizCategoryRow[];
}

export function QuizCategoryChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Ангилалын гүйцэтгэл тооцоолох өгөгдөл алга."
      />
    );
  }

  const isDark    = mounted && resolvedTheme === "dark";
  const gridColor = isDark ? "#334155" : "#e2e8f0";
  const textColor = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9", borderRadius: 8, padding: "10px 14px" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a", borderRadius: 8, padding: "10px 14px" };
  const cursorFill = isDark ? "#334155" : "#f1f5f9";

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="category"
          tick={{ fill: textColor, fontSize: isMobile ? 9 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={0}
          angle={isMobile ? -45 : -15}
          textAnchor="end"
          height={isMobile ? 60 : 50}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: textColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a", fontWeight: 600 }}
          itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
          cursor={{ fill: cursorFill }}
          formatter={(value, _n, item) => {
            const p = item?.payload as QuizCategoryRow | undefined;
            return [`${value}% (${p?.correct ?? 0}/${p?.total ?? 0})`, "Зөв хариулт"];
          }}
        />
        <Bar dataKey="accuracy" fill="#0ea5e9" radius={[3, 3, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}
