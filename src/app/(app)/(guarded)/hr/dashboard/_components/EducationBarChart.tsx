"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LabelList, ResponsiveContainer, Cell,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface Props {
  data: { level: string; label: string; count: number }[];
}

// Боловсролын түвшин бүрийн өнгө (доороос дээш)
const EDU_COLORS = [
  "hsl(var(--muted-foreground))", "hsl(var(--info) / 0.45)", "hsl(var(--info) / 0.65)", "hsl(var(--info) / 0.85)",
  "hsl(var(--info))", "hsl(var(--chart-8) / 0.55)", "hsl(var(--chart-8) / 0.7)", "hsl(var(--chart-8) / 0.85)", "hsl(var(--chart-8))",
];

export function EducationBarChart({ data }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMobile = useIsMobile();

  const hasData = data.some((d) => d.count > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Боловсролын мэдээлэл бүртгэгдээгүй байна." />;
  }

  const total = data.reduce((s, d) => s + d.count, 0);
  const gridColor   ="hsl(var(--border))";
  const textColor   ="hsl(var(--muted-foreground))";
  const boldColor   ="hsl(var(--popover-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

  // Товч шошго — chart дотор урт label-ийг хүрэлгүй болгоно
  function shortLabel(label: string): string {
    if (label.length <= 12) return label;
    // "Бакалавр", "Магистр", "Доктор" гэх мэт товч хэлбэр
    const words = label.split(" ");
    return words[0].length <= 12 ? words[0] : words[0].substring(0, 10) + "…";
  }

  const chartData = data.map((d, i) => ({
    ...d,
    shortLabel: shortLabel(d.label),
    color: EDU_COLORS[i % EDU_COLORS.length],
  }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleClick(entry: any) {
    const level = entry?.level as string | undefined;
    if (!level) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("educationLevel", level);
    router.push(`/hr?${params.toString()}`);
  }

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 240 : 220}>
      <BarChart data={chartData} margin={{ top: 36, right: 8, left: -16, bottom: isMobile ? 24 : 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis
          dataKey="shortLabel"
          tick={{ fill: textColor, fontSize: isMobile ? 9 : 11 }}
          axisLine={false}
          tickLine={false}
          interval={0}
          angle={isMobile ? -35 : 0}
          textAnchor={isMobile ? "end" : "middle"}
          height={isMobile ? 44 : 30}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: textColor, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color:"hsl(var(--popover-foreground))"}}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
          cursor={{ fill:"hsl(var(--muted))"}}
          formatter={(value, _name, props) => {
            const n = Number(value ?? 0);
            const pct = total > 0 ? ((n / total) * 100).toFixed(1) : "0.0";
            return [`${n} (${pct}%)`, props.payload?.label ?? ""];
          }}
        />
        <Bar
          dataKey="count"
          radius={[4, 4, 0, 0]}
          maxBarSize={52}
          cursor="pointer"
          onClick={handleClick}
        >
          {chartData.map((entry) => (
            <Cell key={entry.level} fill={entry.color} />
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
              const pct = total > 0 ? ((n / total) * 100).toFixed(1) : "0.0";
              const cx = (x ?? 0) + (width ?? 0) / 2;
              return (
                <g>
                  <text x={cx} y={(y ?? 0) - 14} textAnchor="middle" fontSize={13} fontWeight={700} fill={boldColor}>{n}</text>
                  <text x={cx} y={(y ?? 0) - 2}  textAnchor="middle" fontSize={10} fill={textColor}>{pct}%</text>
                </g>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
