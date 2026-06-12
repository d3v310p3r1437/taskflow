"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Label,
  ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";

interface Props {
  data: { male: number; female: number; other: number };
}

const SLICES = [
  { key: "male",   label: "Эрэгтэй", color: "#3b82f6" },
  { key: "female", label: "Эмэгтэй", color: "#ec4899" },
  { key: "other",  label: "Бусад",   color: "#94a3b8" },
] as const;

export function GenderDonutChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const chartData = SLICES.map((s) => ({
    name: s.label,
    value: data[s.key],
    color: s.color,
  })).filter((d) => d.value > 0);

  const total = chartData.reduce((s, d) => s + d.value, 0);

  if (total === 0) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Шүүлтэд тохирох ажилтан олдсонгүй." />;
  }

  const isDark = mounted && resolvedTheme === "dark";
  const boldColor  = isDark ? "#f1f5f9" : "#0f172a";
  const mutedColor = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  return (
    <div>
      <ResponsiveContainer width="100%" height={180}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={56}
            outerRadius={82}
            paddingAngle={2}
            dataKey="value"
            strokeWidth={0}
          >
            {chartData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}

            {/* Дугуйн голд нийт тоо */}
            <Label
              position="center"
              content={(props) => {
                const vb = props.viewBox as { cx?: number; cy?: number } | undefined;
                const cx = vb?.cx ?? 0;
                const cy = vb?.cy ?? 0;
                if (!mounted || cx === 0) return null;
                return (
                  <g>
                    <text
                      x={cx}
                      y={cy - 7}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={30}
                      fontWeight={700}
                      fill={boldColor}
                    >
                      {total}
                    </text>
                    <text
                      x={cx}
                      y={cy + 14}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={11}
                      fill={mutedColor}
                    >
                      нийт
                    </text>
                  </g>
                );
              }}
            />
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a" }}
            itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
            formatter={(value, name) => {
              const n = Number(value ?? 0);
              return [`${n} (${((n / total) * 100).toFixed(1)}%)`, String(name)];
            }}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Custom legend */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        {chartData.map((entry) => {
          const pct = ((entry.value / total) * 100).toFixed(1);
          return (
            <div key={entry.name} className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              <span className="text-xs text-muted-foreground">{entry.name}</span>
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {entry.value}
              </span>
              <span
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
                style={{
                  backgroundColor: entry.color + "22",
                  color: entry.color,
                }}
              >
                {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
