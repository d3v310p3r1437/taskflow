"use client";

import React, { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LabelList, ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface LangRow {
  language: string;
  beginner: number;
  intermediate: number;
  advanced: number;
  total: number;
}

interface Props {
  data: LangRow[];
}

const LEVELS = [
  { key: "beginner",     label: "Анхан",  color: "hsl(var(--muted-foreground))" },
  { key: "intermediate", label: "Дунд",   color: "hsl(var(--info))" },
  { key: "advanced",     label: "Ахисан", color: "hsl(var(--chart-8))" },
] as const;

interface CustomTooltipProps {
  active?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any[];
  label?: string;
  isDark: boolean;
}
function CustomTooltip({ active, payload, label, isDark }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const row: LangRow = payload[0].payload;
  const bg     ="hsl(var(--popover))";
  const border ="hsl(var(--border))";
  const title  ="hsl(var(--popover-foreground))";
  const muted  ="hsl(var(--muted-foreground))";
  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 8, padding: "10px 14px", minWidth: 160 }}>
      <p style={{ color: title, fontWeight: 600, fontSize: 13, marginBottom: 6 }}>{label}</p>
      {LEVELS.map(({ key, label: lvLabel, color }) => {
        const n = row[key as keyof LangRow] as number;
        const pct = row.total > 0 ? ((n / row.total) * 100).toFixed(0) : "0";
        return (
          <div key={key} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0 }} />
            <span style={{ color: muted, fontSize: 12, flex: 1 }}>{lvLabel}</span>
            <span style={{ color: title, fontWeight: 600, fontSize: 12, fontVariantNumeric: "tabular-nums" }}>{n}</span>
            <span style={{ color: muted, fontSize: 11, fontVariantNumeric: "tabular-nums" }}>({pct}%)</span>
          </div>
        );
      })}
      <div style={{ borderTop: `1px solid ${border}`, marginTop: 6, paddingTop: 6, display: "flex", justifyContent: "space-between" }}>
        <span style={{ color: muted, fontSize: 12 }}>Нийт</span>
        <span style={{ color: title, fontWeight: 700, fontSize: 12 }}>{row.total}</span>
      </div>
    </div>
  );
}

// LabelList content — dataKey-ийн утга 0 бол нуух
function BarTotalLabel(boldColor: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (props: any): React.ReactElement | null => {
    const { x, y, width, value } = props as {
      x?: number; y?: number; width?: number; value?: number;
    };
    const n = Number(value ?? 0);
    if (n === 0) return null;
    return (
      <text
        x={(x ?? 0) + (width ?? 0) / 2}
        y={(y ?? 0) - 5}
        textAnchor="middle"
        fontSize={13}
        fontWeight={700}
        fill={boldColor}
      >
        {n}
      </text>
    );
  };
}

export function LanguageBarChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Гадаад хэлний мэдээлэл бүртгэгдээгүй байна." />;
  }

  const isDark      = mounted && resolvedTheme === "dark";
  const gridColor   ="hsl(var(--border))";
  const textColor   ="hsl(var(--muted-foreground))";
  const boldColor   ="hsl(var(--popover-foreground))";
  const legendColor ="hsl(var(--muted-foreground))";

  // Нийт тоог зөвхөн хамгийн дээд давхарга (top) дээр харуулна.
  // index-д найдахгүйн тулд chartData-д label field шууд тооцно.
  const chartData = data.map((row) => ({
    ...row,
    // Тухайн stack-ийн хамгийн дээд давхарга нь аль нь болохыг урьдчилан тодорхойлно
    labelAdvanced:     row.advanced > 0 ? row.total : 0,
    labelIntermediate: row.advanced === 0 && row.intermediate > 0 ? row.total : 0,
    labelBeginner:     row.advanced === 0 && row.intermediate === 0 && row.beginner > 0 ? row.total : 0,
  }));

  const labelFn = BarTotalLabel(boldColor);

  return (
    <div>
      <ResponsiveContainer width="100%" height={isMobile ? 240 : 220}>
        <BarChart data={chartData} margin={{ top: 28, right: 8, left: -16, bottom: isMobile ? 24 : 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
          <XAxis
            dataKey="language"
            tick={{ fill: textColor, fontSize: isMobile ? 9 : 12 }}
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
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <Tooltip content={(p: any) => <CustomTooltip {...p} isDark={isDark} />} cursor={{ fill:"hsl(var(--muted))"}} />

          <Bar key="beginner" dataKey="beginner" stackId="lang" fill="hsl(var(--muted-foreground))" maxBarSize={52} radius={[0, 0, 0, 0]}>
            <LabelList dataKey="labelBeginner" content={labelFn} />
          </Bar>
          <Bar key="intermediate" dataKey="intermediate" stackId="lang" fill="hsl(var(--info))" maxBarSize={52} radius={[0, 0, 0, 0]}>
            <LabelList dataKey="labelIntermediate" content={labelFn} />
          </Bar>
          <Bar key="advanced" dataKey="advanced" stackId="lang" fill="hsl(var(--chart-8))" maxBarSize={52} radius={[4, 4, 0, 0]}>
            <LabelList dataKey="labelAdvanced" content={labelFn} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <div className="mt-2 flex items-center justify-center gap-x-5 gap-y-1 flex-wrap">
        {LEVELS.map(({ key, label, color }) => (
          <div key={key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
            <span className="text-xs" style={{ color: legendColor }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
