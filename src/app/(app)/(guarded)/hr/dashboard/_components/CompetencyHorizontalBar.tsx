"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LabelList, ResponsiveContainer,
} from "recharts";
import { EmptyState } from "@/components/shared";

interface Props {
  data: { key: string; label: string; avg: number }[];
}

const BAR_HEIGHT = 36;
const MIN_HEIGHT  = 80;
const MARGIN_RIGHT = 80;
const MARGIN_LEFT = 8;
// Баар унших боломжтой хамгийн бага талбай (YAxis-ийн ард) — үүнээс бага бол
// squeeze хийхийн оронд хэвтээ гүйлгэнэ.
const MIN_PLOT_WIDTH = 140;
// Чадамжийн дундаж онооны өнгөт шкал (1–4)
const SCORE_COLOR = "#6366f1"; // Индиго

export function CompetencyHorizontalBar({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const hasData = data.some((d) => d.avg > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Чадамжийн үнэлгээ бүртгэгдээгүй байна." />;
  }

  const isDark      = mounted && resolvedTheme === "dark";
  const gridColor   = isDark ? "#334155" : "#e2e8f0";
  const textColor   = isDark ? "#94a3b8" : "#64748b";
  const boldColor   = isDark ? "#e2e8f0" : "#1e293b";
  const tooltipStyle = isDark
    ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
    : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" };

  const activeData = data.filter((d) => d.avg > 0);
  const maxNameLen = Math.max(...activeData.map((d) => d.label.length));
  const yAxisWidth = Math.min(Math.max(maxNameLen * 6, 80), 200);
  const chartHeight = Math.max(activeData.length * BAR_HEIGHT + 40, MIN_HEIGHT);
  // Нарийн дэлгэцэд YAxis өргөн том нэртэй ангилалд баарны талбайг бараг арчих тул
  // squeeze-ийн оронд хэвтээ гүйлгэдэг болгов (доорх overflow-x-auto). Desktop-д
  // карт минимум өргөнөөс өргөн тул харагдац өөрчлөгдөхгүй.
  const minChartWidth = yAxisWidth + MARGIN_RIGHT + MARGIN_LEFT + MIN_PLOT_WIDTH;

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: minChartWidth }}>
        <ResponsiveContainer width="100%" height={chartHeight}>
          <BarChart
            layout="vertical"
            data={activeData}
            margin={{ top: 4, right: MARGIN_RIGHT, left: MARGIN_LEFT, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
            <XAxis
              type="number"
              domain={[0, 4]}
              ticks={[1, 2, 3, 4]}
              tick={{ fill: textColor, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="label"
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
                return [n.toFixed(2), "Дундаж оноо"];
              }}
            />
            <Bar dataKey="avg" radius={[0, 4, 4, 0]} maxBarSize={22} fill={SCORE_COLOR}>
              <LabelList
                dataKey="avg"
                position="right"
                content={(props) => {
                  const { x, y, width, height, value } = props as {
                    x?: number; y?: number; width?: number; height?: number; value?: number;
                  };
                  const n = Number(value ?? 0);
                  if (n === 0) return null;
                  const lx = (x ?? 0) + (width ?? 0) + 8;
                  const ly = (y ?? 0) + (height ?? 0) / 2;
                  return (
                    <text x={lx} y={ly} dominantBaseline="middle" fontSize={13} fontWeight={700} fill={boldColor}>
                      {n.toFixed(2)}
                      <tspan dx={3} fontSize={10} fill={textColor}>/4</tspan>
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
