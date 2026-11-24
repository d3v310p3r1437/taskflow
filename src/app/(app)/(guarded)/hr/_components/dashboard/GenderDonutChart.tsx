"use client";

import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Label,
  ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { EmptyState } from "@/components/shared";

interface Props {
  data: { male: number; female: number; other: number };
}

const SLICES = [
  { key: "male",   label: "Эрэгтэй", color: "hsl(var(--chart-1))" },
  { key: "female", label: "Эмэгтэй", color: "hsl(var(--chart-5))" },
  { key: "other",  label: "Бусад",   color: "hsl(var(--muted-foreground))" },
] as const;

export function GenderDonutChart({ data }: Props) {

  const chartData = SLICES.map((s) => ({
    name: s.label,
    value: data[s.key],
    color: s.color,
  })).filter((d) => d.value > 0);

  const total = chartData.reduce((s, d) => s + d.value, 0);

  if (total === 0) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Шүүлтэд тохирох ажилтан олдсонгүй." />;
  }

  const boldColor  ="hsl(var(--popover-foreground))";
  const mutedColor ="hsl(var(--muted-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
                if (cx === 0) return null;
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
            labelStyle={{ color:"hsl(var(--popover-foreground))"}}
            itemStyle={{ color:"hsl(var(--muted-foreground))"}}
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
