"use client";

import { useState, useEffect } from "react";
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
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";

interface Props {
  data: { label: string; count: number }[];
}

const AGE_COLORS = ["hsl(var(--chart-8) / 0.55)", "hsl(var(--chart-8) / 0.7)", "hsl(var(--chart-8) / 0.85)", "hsl(var(--chart-8))"];

export function AgeBarChart({ data }: Props) {

  const hasData = data.some((d) => d.count > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Шүүлтэд тохирох ажилтан олдсонгүй." />;
  }

  const total = data.reduce((s, d) => s + d.count, 0);
  const gridColor  ="hsl(var(--border))";
  const textColor  ="hsl(var(--muted-foreground))";
  const boldColor  ="hsl(var(--popover-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
          labelStyle={{ color:"hsl(var(--popover-foreground))"}}
          itemStyle={{ color:"hsl(var(--muted-foreground))"}}
          cursor={{ fill:"hsl(var(--muted))"}}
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
