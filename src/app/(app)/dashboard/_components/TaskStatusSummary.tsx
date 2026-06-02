"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import type { TaskStatusCounts } from "@/server/actions/dashboard";

const STATUS_CONFIG: {
  key: keyof TaskStatusCounts;
  label: string;
  color: string;
  bg: string;
  text: string;
  dot: string;
}[] = [
  { key: "todo",        label: "Хийгдэх",      color: "#94a3b8", bg: "bg-slate-200 dark:bg-slate-800",    text: "text-slate-800 dark:text-slate-300",  dot: "bg-slate-500"  },
  { key: "in_progress", label: "Хийгдэж буй",  color: "#3b82f6", bg: "bg-blue-100 dark:bg-blue-950/40",  text: "text-blue-800 dark:text-blue-300",    dot: "bg-blue-500"   },
  { key: "review",      label: "Хянагдаж буй", color: "#f59e0b", bg: "bg-amber-100 dark:bg-amber-950/40",text: "text-amber-800 dark:text-amber-300",  dot: "bg-amber-500"  },
  { key: "done",        label: "Дууссан",       color: "#22c55e", bg: "bg-green-100 dark:bg-green-950/40",text: "text-green-800 dark:text-green-300",  dot: "bg-green-500"  },
  { key: "cancelled",   label: "Цуцлагдсан",   color: "#f87171", bg: "bg-red-100 dark:bg-red-950/40",    text: "text-red-800 dark:text-red-300",      dot: "bg-red-400"    },
];

interface Props {
  counts: TaskStatusCounts;
}

type ChartEntry = { name: string; value: number; color: string };

interface TooltipEntry {
  name: string;
  value: number;
  payload: ChartEntry;
}

function CustomTooltip({ active, payload }: { active?: boolean; payload?: TooltipEntry[] }) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-lg text-sm">
      <div className="flex items-center gap-2 font-medium text-foreground">
        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: item.payload.color }} />
        {item.name}
      </div>
      <p className="mt-0.5 text-muted-foreground pl-[18px]">{item.value} даалгавар</p>
    </div>
  );
}

export function TaskStatusSummary({ counts }: Props) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const chartData: ChartEntry[] = STATUS_CONFIG
    .filter(({ key }) => counts[key] > 0)
    .map(({ key, label, color }) => ({ name: label, value: counts[key], color }));

  return (
    <div className="space-y-4">
      {/* Donut chart */}
      {total > 0 ? (
        <div className="relative">
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={68}
                outerRadius={98}
                paddingAngle={2}
                dataKey="value"
                strokeWidth={0}
                isAnimationActive
              >
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>

          {/* Center total */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-3xl font-bold tabular-nums text-foreground">{total}</p>
            <p className="text-xs text-muted-foreground">нийт</p>
          </div>
        </div>
      ) : (
        <div className="flex h-[220px] flex-col items-center justify-center gap-1">
          <p className="text-sm font-medium text-foreground">Даалгавар байхгүй байна</p>
          <p className="text-xs text-muted-foreground">Даалгавар нэмэгдэх үед график харагдана</p>
        </div>
      )}

      {/* Status grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {STATUS_CONFIG.map(({ key, label, bg, text, dot }) => (
          <div key={key} className={`${bg} rounded-lg px-3 py-2.5 flex items-center gap-2`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
            <div className="min-w-0">
              <p className={`text-lg font-semibold tabular-nums ${text}`}>{counts[key]}</p>
              <p className={`text-xs truncate ${text} opacity-90`}>{label}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
