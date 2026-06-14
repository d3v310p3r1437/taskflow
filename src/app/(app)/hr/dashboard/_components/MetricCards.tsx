import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  UserMinus,
  ClipboardList,
  RotateCcw,
  ArrowDownToLine,
  UserRound,
  CalendarOff,
  Sunset,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

interface MetricCardProps {
  label: string;
  value: number;
  icon: React.ElementType;
  colorClass: string;
  bgClass: string;
  sublabel?: string;
}

function MetricCard({ label, value, icon: Icon, colorClass, bgClass, sublabel }: MetricCardProps) {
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

export function MetricCards({ data }: { data: HrDashboardData }) {
  const cards: MetricCardProps[] = [
    {
      label: "Нийт ажилтан",
      value: data.totalEmployees,
      icon: Users,
      colorClass: "text-blue-500",
      bgClass: "bg-blue-500/10",
    },
    {
      label: "Идэвхтэй",
      value: data.activeEmployees,
      icon: UserCheck,
      colorClass: "text-emerald-500",
      bgClass: "bg-emerald-500/10",
    },
    {
      label: "Чөлөөтэй",
      value: data.onLeaveEmployees,
      icon: CalendarOff,
      colorClass: "text-amber-500",
      bgClass: "bg-amber-500/10",
    },
    {
      label: "Архивласан",
      value: data.archivedEmployees,
      icon: UserX,
      colorClass: "text-slate-500",
      bgClass: "bg-slate-500/10",
    },
    {
      label: "Тэтгэвэрт гарсан",
      sublabel: "Сонгосон интервалд",
      value: data.retiredInPeriod,
      icon: Sunset,
      colorClass: "text-violet-500",
      bgClass: "bg-violet-500/10",
    },
    {
      label: "Хавсран идэвхтэй",
      value: data.havsranCount,
      icon: RotateCcw,
      colorClass: "text-orange-500",
      bgClass: "bg-orange-500/10",
    },
    {
      label: "Орлон гүйцэтгэгч",
      value: data.coversCount,
      icon: ArrowDownToLine,
      colorClass: "text-purple-500",
      bgClass: "bg-purple-500/10",
    },
    {
      label: "Хүлээгдэж буй хүсэлт",
      value: data.pendingRequests,
      icon: ClipboardList,
      colorClass: "text-yellow-500",
      bgClass: "bg-yellow-500/10",
    },
    {
      label: "Томилогдсон",
      sublabel: "Сонгосон интервалд",
      value: data.appointedInPeriod,
      icon: UserPlus,
      colorClass: "text-teal-500",
      bgClass: "bg-teal-500/10",
    },
    {
      label: "Чөлөөлөгдсөн",
      sublabel: "Сонгосон интервалд",
      value: data.dismissedInPeriod,
      icon: UserMinus,
      colorClass: "text-red-500",
      bgClass: "bg-red-500/10",
    },
    {
      label: "Шинэ бүртгэл",
      sublabel: "Сонгосон интервалд",
      value: data.newlyRegistered,
      icon: UserRound,
      colorClass: "text-indigo-500",
      bgClass: "bg-indigo-500/10",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {cards.map((card) => (
        <MetricCard key={card.label} {...card} />
      ))}
    </div>
  );
}
