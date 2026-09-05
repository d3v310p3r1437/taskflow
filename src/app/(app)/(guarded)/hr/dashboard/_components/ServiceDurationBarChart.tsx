"use client";

import React, { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LabelList, ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";
import { useIsMobile } from "@/hooks/use-is-mobile";

interface Props {
  data: { label: string; org: number; extra: number }[];
}

// org  = байгуулагад N жил (ногоон, доод давхарга)
// extra = нийт стажийн bucket нь байгуулагадаас өндөр ажилтны тоо (индиго, дээд давхарга)
const COLORS = {
  org:   "#22c55e",
  extra: "#6366f1",
};

interface TtProps { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string; isDark: boolean }
function SvcTooltip({ active, payload, label, isDark }: TtProps) {
  if (!active || !payload?.length) return null;
  const org   = payload.find((p) => p.dataKey === "org")?.value   ?? 0;
  const extra = payload.find((p) => p.dataKey === "extra")?.value ?? 0;
  const bg     = isDark ? "#1e293b" : "#ffffff";
  const border = isDark ? "#334155" : "#e2e8f0";
  const title  = isDark ? "#f1f5f9" : "#0f172a";
  const muted  = isDark ? "#94a3b8" : "#64748b";
  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 8, padding: "10px 14px", minWidth: 170 }}>
      <p style={{ color: title, fontWeight: 600, fontSize: 13, marginBottom: 6 }}>{label}</p>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: COLORS.org, flexShrink: 0 }} />
        <span style={{ color: muted, fontSize: 12, flex: 1 }}>Байгуулагад</span>
        <span style={{ color: title, fontWeight: 700, fontSize: 13 }}>{org}</span>
      </div>
      {extra > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: COLORS.extra, flexShrink: 0 }} />
          <span style={{ color: muted, fontSize: 12, flex: 1 }}>Нийт (нэмэлт)</span>
          <span style={{ color: title, fontWeight: 700, fontSize: 13 }}>{extra}</span>
        </div>
      )}
    </div>
  );
}

// LabelList content — хамгийн дээд bar дээр нийт тоо
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function TopLabel(boldColor: string, data: Props["data"]): (props: any) => React.ReactElement | null {
  return (props) => {
    const { x, y, width, value, index } = props as {
      x?: number; y?: number; width?: number; value?: number; index?: number;
    };
    const n = Number(value ?? 0);
    if (n === 0) return null;
    // extra bar-ийн label — extra > 0 үед дэлхийн дээд цэг нь extra
    const total = (index !== undefined && data[index])
      ? data[index].org + data[index].extra
      : n;
    if (total === 0) return null;
    return (
      <text
        x={(x ?? 0) + (width ?? 0) / 2}
        y={(y ?? 0) - 5}
        textAnchor="middle"
        fontSize={12}
        fontWeight={700}
        fill={boldColor}
      >
        {total}
      </text>
    );
  };
}

// org bar label — extra === 0 үед (бүхэл баар нь org) зөвхөн харуулна
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function OrgLabel(boldColor: string, data: Props["data"]): (props: any) => React.ReactElement | null {
  return (props) => {
    const { x, y, width, value, index } = props as {
      x?: number; y?: number; width?: number; value?: number; index?: number;
    };
    const n = Number(value ?? 0);
    // Зөвхөн extra === 0 болон n > 0 үед харуулна
    const hasExtra = index !== undefined && data[index] ? data[index].extra > 0 : false;
    if (n === 0 || hasExtra) return null;
    return (
      <text
        x={(x ?? 0) + (width ?? 0) / 2}
        y={(y ?? 0) - 5}
        textAnchor="middle"
        fontSize={12}
        fontWeight={700}
        fill={boldColor}
      >
        {n}
      </text>
    );
  };
}

export function ServiceDurationBarChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isMobile = useIsMobile();

  const hasData = data.some((d) => d.org > 0 || d.extra > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Ажилласан хугацааны мэдээлэл олдсонгүй." />;
  }

  const isDark      = mounted && resolvedTheme === "dark";
  const gridColor   = isDark ? "#334155" : "#e2e8f0";
  const textColor   = isDark ? "#94a3b8" : "#64748b";
  const boldColor   = isDark ? "#e2e8f0" : "#1e293b";
  const legendColor = isDark ? "#94a3b8" : "#64748b";

  const chartData = data.map((d) => ({ ...d, displayLabel: `${d.label} жил` }));
  const topLabelFn = TopLabel(boldColor, data);
  const orgLabelFn = OrgLabel(boldColor, data);

  const hasExtra = data.some((d) => d.extra > 0);

  return (
    <div>
      <ResponsiveContainer width="100%" height={isMobile ? 240 : 220}>
        <BarChart data={chartData} margin={{ top: 28, right: 8, left: -16, bottom: isMobile ? 24 : 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
          <XAxis
            dataKey="displayLabel"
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
          <Tooltip content={(p: any) => <SvcTooltip {...p} isDark={isDark} />} cursor={{ fill: isDark ? "#334155" : "#f1f5f9" }} />

          {/* Доод давхарга: байгуулагад */}
          <Bar dataKey="org" stackId="svc" fill={COLORS.org} radius={[0, 0, 0, 0]} maxBarSize={64}>
            <LabelList dataKey="org" content={orgLabelFn} />
          </Bar>

          {/* Дээд давхарга: нэмэлт нийт стаж */}
          <Bar dataKey="extra" stackId="svc" fill={COLORS.extra} radius={[4, 4, 0, 0]} maxBarSize={64}>
            <LabelList dataKey="extra" content={topLabelFn} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div className="mt-2 flex items-center justify-center gap-x-5 gap-y-1 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: COLORS.org }} />
          <span className="text-xs" style={{ color: legendColor }}>Байгуулагад</span>
        </div>
        {hasExtra && (
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: COLORS.extra }} />
            <span className="text-xs" style={{ color: legendColor }}>Нийт (гаднах туршлагатай)</span>
          </div>
        )}
      </div>
    </div>
  );
}
