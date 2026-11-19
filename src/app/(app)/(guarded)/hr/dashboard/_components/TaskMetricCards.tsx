"use client";

import {
  ClipboardList,
  CheckCircle2,
  XCircle,
  Zap,
  Eye,
  AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

interface CardProps {
  label: string;
  sublabel?: string;
  value: number;
  icon: React.ElementType;
  colorClass: string;
  bgClass: string;
}

function MetricCard({ label, sublabel, value, icon: Icon, colorClass, bgClass }: CardProps) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground leading-none truncate">{label}</p>
          {sublabel && (
            <p className="mt-0.5 text-[10px] text-muted-foreground/60 leading-none">{sublabel}</p>
          )}
          <p className={cn("mt-2.5 text-3xl font-bold tracking-tight", colorClass)}>{value}</p>
        </div>
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", bgClass)}>
          <Icon className={cn("h-5 w-5", colorClass)} />
        </div>
      </div>
    </div>
  );
}

export function TaskMetricCards({ data }: { data: HrDashboardData }) {
  const { taskStats } = data;

  const cards: CardProps[] = [
    {
      label:      "Өгөгдсөн даалгавар",
      sublabel:   "Сонгосон интервалд",
      value:      taskStats.assignedInPeriod,
      icon:       ClipboardList,
      colorClass: "text-info",
      bgClass:    "bg-info/10",
    },
    {
      label:      "Хаасан даалгавар",
      sublabel:   "Сонгосон интервалд",
      value:      taskStats.closedInPeriod,
      icon:       CheckCircle2,
      colorClass: "text-success",
      bgClass:    "bg-success/10",
    },
    {
      label:      "Цуцлагдсан",
      sublabel:   "Сонгосон интервалд",
      value:      taskStats.cancelledInPeriod,
      icon:       XCircle,
      colorClass: "text-muted-foreground",
      bgClass:    "bg-muted-foreground/10",
    },
    {
      label:      "Идэвхтэй",
      sublabel:   "Одоогийн байдал",
      value:      taskStats.activeNow,
      icon:       Zap,
      colorClass: "text-chart-7",
      bgClass:    "bg-chart-7/10",
    },
    {
      label:      "Хянагдаж буй",
      sublabel:   "Одоогийн байдал",
      value:      taskStats.inReviewNow,
      icon:       Eye,
      colorClass: "text-chart-3",
      bgClass:    "bg-chart-3/10",
    },
    {
      label:      "Хугацаа хэтэрсэн",
      sublabel:   "Одоогийн байдал",
      value:      taskStats.overdueNow,
      icon:       AlertTriangle,
      colorClass: taskStats.overdueNow > 0 ? "text-danger" : "text-success",
      bgClass:    taskStats.overdueNow > 0 ? "bg-danger/10" : "bg-success/10",
    },
  ];

  // 375-414px-д 2 баганад шошго таслагддаг тул нэг баганаас эхэлнэ — desktop (lg) хэвээр
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
      {cards.map((card) => (
        <MetricCard key={card.label} {...card} />
      ))}
    </div>
  );
}
