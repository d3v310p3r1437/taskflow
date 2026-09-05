import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  UserMinus,
  ClipboardList,
  RotateCcw,
  UserRound,
  CalendarOff,
  Sunset,
  Briefcase,
  FileText,
  Timer,
  ArrowLeftRight,
  UserCog,
  Accessibility,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";
import {
  APPOINTMENT_SUBTYPES,
  APPOINTMENT_SUBTYPE_LABELS,
} from "@/db/schema";

interface BreakdownItem {
  label: string;
  value: number;
}

export interface MetricCardProps {
  label: string;
  value: number | string;
  icon: React.ElementType;
  colorClass: string;
  bgClass: string;
  sublabel?: string;
  breakdown?: BreakdownItem[];
}

export function MetricCard({ label, value, icon: Icon, colorClass, bgClass, sublabel, breakdown }: MetricCardProps) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md flex flex-col">
      <div className="flex items-start justify-between gap-3 flex-1">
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
      {breakdown && breakdown.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-border/50 pt-2.5">
          {breakdown.map((b) => (
            <span key={b.label} className="text-[10px] text-muted-foreground leading-none">
              {b.label}:{" "}
              <span className="font-semibold text-foreground">{b.value}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Subtype тус бүрийн icon + өнгийн тохиргоо
const SUBTYPE_CONFIG: Record<
  string,
  { icon: React.ElementType; colorClass: string; bgClass: string }
> = {
  undsen:         { icon: Briefcase,      colorClass: "text-blue-500",   bgClass: "bg-blue-500/10" },
  geree:          { icon: FileText,       colorClass: "text-cyan-500",   bgClass: "bg-cyan-500/10" },
  turshilt:       { icon: Timer,          colorClass: "text-lime-600",   bgClass: "bg-lime-500/10" },
  havsran:        { icon: RotateCcw,      colorClass: "text-orange-500", bgClass: "bg-orange-500/10" },
  tur_orlon:      { icon: ArrowLeftRight, colorClass: "text-purple-500", bgClass: "bg-purple-500/10" },
  hunii_oron_tur: { icon: UserCog,        colorClass: "text-rose-500",   bgClass: "bg-rose-500/10" },
};

export function MetricCards({ data }: { data: HrDashboardData }) {
  const havsranTotal  = data.subtypeCounts["havsran"] ?? 0;
  const havsranCovers = data.havsranCoversCount;
  const havsranVacant = Math.max(0, havsranTotal - havsranCovers);

  const cards: MetricCardProps[] = [
    {
      label: "Нийт ажилтан",
      sublabel: "Давхардаагүй",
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
    // Subtype картууд — хавсранаас бусад нь тусдаа
    ...APPOINTMENT_SUBTYPES.filter((s) => s !== "havsran").map((subtype) => {
      const cfg = SUBTYPE_CONFIG[subtype] ?? {
        icon: UserRound,
        colorClass: "text-gray-500",
        bgClass: "bg-gray-500/10",
      };
      return {
        label: APPOINTMENT_SUBTYPE_LABELS[subtype],
        value: data.subtypeCounts[subtype] ?? 0,
        ...cfg,
      };
    }),
    // Хавсран гүйцэтгэх — хүний оронд vs сул орон тоонд задаргаатайгаар
    {
      label: APPOINTMENT_SUBTYPE_LABELS["havsran"],
      value: havsranTotal,
      icon: RotateCcw,
      colorClass: "text-orange-500",
      bgClass: "bg-orange-500/10",
      breakdown: [
        { label: "Хүний оронд", value: havsranCovers },
        { label: "Сул орон тоонд", value: havsranVacant },
      ],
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
    // 🔴 ХЧА карт — зөвхөн идэвхтэй бичлэгтэй (>0) үед харагдана. 0 бол DOM-д ороохгүй.
    ...(data.disabilityActiveCount > 0
      ? [{
          label: "Хөдөлмөрийн чадвар алдалт",
          sublabel: "Энэ онд идэвхтэй",
          value: data.disabilityActiveCount,
          icon: Accessibility,
          colorClass: "text-teal-600",
          bgClass: "bg-teal-500/10",
        } satisfies MetricCardProps]
      : []),
  ];

  // 375-414px-д 2 баганад олон үгтэй монгол шошго таслагддаг тул нэг баганаас эхэлнэ — desktop (lg/xl) хэвээр
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {cards.map((card) => (
        <MetricCard key={card.label} {...card} />
      ))}
    </div>
  );
}
