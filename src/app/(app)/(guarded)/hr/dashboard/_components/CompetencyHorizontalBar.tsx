"use client";

import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LabelList, ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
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
const SCORE_COLOR = "hsl(var(--chart-8))"; // Индиго

export function CompetencyHorizontalBar({ data }: Props) {

  const hasData = data.some((d) => d.avg > 0);
  if (!hasData) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Чадамжийн үнэлгээ бүртгэгдээгүй байна." />;
  }

  const gridColor   ="hsl(var(--border))";
  const textColor   ="hsl(var(--muted-foreground))";
  const boldColor   ="hsl(var(--popover-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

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
              labelStyle={{ color:"hsl(var(--popover-foreground))"}}
              itemStyle={{ color:"hsl(var(--muted-foreground))"}}
              cursor={{ fill:"hsl(var(--muted))"}}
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
