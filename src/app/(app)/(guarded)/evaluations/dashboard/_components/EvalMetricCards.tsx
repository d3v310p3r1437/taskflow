import { ClipboardCheck, Clock, TrendingUp, Users, UserCheck, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EvalDashboardData } from "@/server/actions/performance-evaluations";

function MetricCard({
  label,
  value,
  sublabel,
  icon: Icon,
  colorClass,
  bgClass,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ElementType;
  colorClass: string;
  bgClass: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm flex flex-col">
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

function gapColor(gap: number) {
  if (gap > 3)  return "text-amber-500";
  if (gap < -3) return "text-blue-500";
  return "text-emerald-500";
}

function gapBg(gap: number) {
  if (gap > 3)  return "bg-amber-500/10";
  if (gap < -3) return "bg-blue-500/10";
  return "bg-emerald-500/10";
}

function gapSublabel(gap: number) {
  if (gap > 3)  return "Ажилтнууд өөрийгөө өндрөөр үнэлдэг";
  if (gap < -3) return "Ажилтнууд өөрийгөө доогуур үнэлдэг";
  return "Өөрийн ба удирдлагын оноо нийцтэй";
}

export function EvalMetricCards({ data }: { data: EvalDashboardData }) {
  const selfPct =
    data.totalCount > 0
      ? Math.round((data.selfEvaluatedCount / data.totalCount) * 100)
      : 0;

  const gap = data.scoreDelta;
  const gapDisplay = gap != null ? (gap > 0 ? `+${gap}` : `${gap}`) : "—";

  return (
    // 375-414px-д 2 баганад урт шошго ("Өөрийн vs удирдлагын зөрүү" гэх мэт) таслагддаг тул
    // нэг баганаас эхэлнэ.
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
      <MetricCard
        label="Нийт үнэлгээ"
        value={data.totalCount}
        icon={ClipboardCheck}
        colorClass="text-blue-500"
        bgClass="bg-blue-500/10"
      />
      <MetricCard
        label="Дууссан"
        value={data.completedCount}
        icon={TrendingUp}
        colorClass="text-emerald-500"
        bgClass="bg-emerald-500/10"
      />
      <MetricCard
        label="Хүлээгдэж буй"
        value={data.pendingCount}
        icon={Clock}
        colorClass="text-amber-500"
        bgClass="bg-amber-500/10"
      />
      <MetricCard
        label="Дундаж эцсийн оноо"
        sublabel="Дууссан үнэлгээнүүдээр"
        value={data.avgFinalScore != null ? `${data.avgFinalScore}` : "—"}
        icon={Users}
        colorClass="text-violet-500"
        bgClass="bg-violet-500/10"
      />
      <MetricCard
        label="Өөрийгөө үнэлсэн"
        sublabel={`${data.selfEvaluatedCount} / ${data.totalCount} үнэлгээ (${selfPct}%)`}
        value={data.selfEvaluatedCount}
        icon={UserCheck}
        colorClass="text-indigo-500"
        bgClass="bg-indigo-500/10"
      />
      <MetricCard
        label="Өөрийн vs удирдлагын зөрүү"
        sublabel={gap != null ? gapSublabel(gap) : "Оноо байхгүй"}
        value={gapDisplay}
        icon={ArrowUpDown}
        colorClass={gap != null ? gapColor(gap) : "text-muted-foreground"}
        bgClass={gap != null ? gapBg(gap) : "bg-muted"}
      />
    </div>
  );
}
