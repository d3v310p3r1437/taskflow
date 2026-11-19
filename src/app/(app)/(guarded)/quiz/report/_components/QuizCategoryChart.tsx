"use client";

import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { QuizCategoryRow } from "@/server/actions/quiz-report";

interface Props {
  data: QuizCategoryRow[];
}

export function QuizCategoryChart({ data }: Props) {
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <EmptyState
        title="Өгөгдөл байхгүй"
        description="Ангилалын гүйцэтгэл тооцоолох өгөгдөл алга."
      />
    );
  }

  const gridColor ="hsl(var(--border))";
  const textColor ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;
  const cursorFill ="hsl(var(--muted))";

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
          labelStyle={{ color:"hsl(var(--popover-foreground))", fontWeight: 600 }}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
          cursor={{ fill: cursorFill }}
          formatter={(value, _n, item) => {
            const p = item?.payload as QuizCategoryRow | undefined;
            return [`${value}% (${p?.correct ?? 0}/${p?.total ?? 0})`, "Зөв хариулт"];
          }}
        />
        <Bar dataKey="accuracy" fill="hsl(var(--info))" radius={[3, 3, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}
