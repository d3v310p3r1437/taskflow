import type { BriefingReportData } from "@/server/actions/daily-briefing";
import { cn } from "@/lib/utils";

interface Props {
  summary: BriefingReportData["summary"];
}

export function BriefingSummaryCards({ summary }: Props) {
  const { totalEmployees, avgPct, todayAcked, todayPct } = summary;

  const cards = [
    {
      label:   "Нийт ажилтан",
      value:   totalEmployees.toString(),
      sub:     "идэвхтэй",
      color:   "text-foreground",
    },
    {
      label:   "Дундаж хувь",
      value:   `${avgPct}%`,
      sub:     "хугацааны дундаж",
      color:   avgPct >= 80 ? "text-success"
               : avgPct >= 50 ? "text-warning"
               : "text-danger",
    },
    {
      label:   "Өнөөдөр танилцсан",
      value:   todayPct !== null ? `${todayPct}%` : "—",
      sub:     todayPct !== null ? `${todayAcked} / ${totalEmployees} хүн` : "өнөөдрийн мэдээлэл байхгүй",
      color:   todayPct === null ? "text-muted-foreground"
               : todayPct >= 80 ? "text-success"
               : todayPct >= 50 ? "text-warning"
               : "text-danger",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs text-muted-foreground">{c.label}</p>
          <p className={cn("mt-1 text-2xl font-bold", c.color)}>{c.value}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}
