"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import { useRouter, useSearchParams } from "next/navigation";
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
import { EmptyState } from "@/components/shared";
import { getUnitColor } from "@/lib/utils/unit-colors";

interface Props {
  data: { unitId: string; unitName: string; count: number }[];
  currentOrgUnitId?: string;
}

const BAR_HEIGHT = 38;
const MIN_HEIGHT = 80;
const MARGIN_RIGHT = 96;
const MARGIN_LEFT = 8;
// Баар унших боломжтой хамгийн бага талбай (YAxis-ийн ард) — үүнээс бага бол
// squeeze хийхийн оронд хэвтээ гүйлгэнэ.
const MIN_PLOT_WIDTH = 140;

export function UnitHorizontalBarChart({ data, currentOrgUnitId }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const router = useRouter();
  const searchParams = useSearchParams();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleBarClick(entry: any) {
    const unitId = entry?.unitId as string | undefined;
    if (!unitId) return;
    const params = new URLSearchParams(searchParams.toString());
    if (unitId === currentOrgUnitId) {
      params.delete("orgUnitId");
    } else {
      params.set("orgUnitId", unitId);
    }
    router.push(`/hr?${params.toString()}`);
  }

  if (data.length === 0) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Primary нэгж тогтоосон ажилтан олдсонгүй." />;
  }

  const total = data.reduce((s, d) => s + d.count, 0);
  const isDark = mounted && resolvedTheme === "dark";
  const gridColor   = isDark ? "#334155" : "#e2e8f0";
  const textColor   = isDark ? "#94a3b8" : "#64748b";
  const boldColor   = isDark ? "#e2e8f0" : "#1e293b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  const chartHeight = Math.max(data.length * BAR_HEIGHT + 40, MIN_HEIGHT);
  const maxNameLen  = Math.max(...data.map((d) => d.unitName.length));
  const yAxisWidth  = Math.min(Math.max(maxNameLen * 6.5, 80), 180);
  // Нарийн дэлгэцэд YAxis өргөн том нэртэй нэгжид баарны талбайг бараг арчих тул
  // squeeze-ийн оронд хэвтээ гүйлгэдэг болгов (доорх overflow-x-auto). Desktop-д
  // карт минимум өргөнөөс өргөн тул харагдац өөрчлөгдөхгүй.
  const minChartWidth = yAxisWidth + MARGIN_RIGHT + MARGIN_LEFT + MIN_PLOT_WIDTH;

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: minChartWidth }}>
        <ResponsiveContainer width="100%" height={chartHeight}>
          <BarChart
            layout="vertical"
            data={data}
            margin={{ top: 4, right: MARGIN_RIGHT, left: MARGIN_LEFT, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fill: textColor, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="unitName"
              width={yAxisWidth}
              tick={{ fill: textColor, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={{ color: isDark ? "#f1f5f9" : "#0f172a" }}
              itemStyle={{ color: isDark ? "#94a3b8" : "#64748b" }}
              cursor={{ fill: isDark ? "#334155" : "#f1f5f9" }}
              formatter={(value) => {
                const n = Number(value ?? 0);
                const pct = total > 0 ? ((n / total) * 100).toFixed(1) : "0.0";
                return [`${n} (${pct}%)`, "Ажилтан"];
              }}
            />
            <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={24} cursor="pointer" onClick={handleBarClick}>
              {data.map((entry) => (
                <Cell key={entry.unitId} fill={getUnitColor(entry.unitId).ring} />
              ))}

              {/* Баарны баруун талд тоо · хувь */}
              <LabelList
                dataKey="count"
                position="right"
                content={(props) => {
                  const { x, y, width, height, value } = props as {
                    x?: number; y?: number; width?: number; height?: number; value?: number;
                  };
                  const n = Number(value ?? 0);
                  if (n === 0) return null;
                  const pct = total > 0 ? ((n / total) * 100).toFixed(1) : "0.0";
                  const lx = (x ?? 0) + (width ?? 0) + 8;
                  const ly = (y ?? 0) + (height ?? 0) / 2;
                  return (
                    <text x={lx} y={ly} dominantBaseline="middle" fontSize={12}>
                      <tspan fontWeight={700} fill={boldColor}>{n}</tspan>
                      <tspan dx={3} fontSize={10} fill={textColor}>({pct}%)</tspan>
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
