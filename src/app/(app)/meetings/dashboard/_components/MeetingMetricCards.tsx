import type { MeetingDashboardData } from "@/server/actions/meetings";
import { cn } from "@/lib/utils";

interface Props {
  summary: MeetingDashboardData["summary"];
}

function scoreColor(score: number | null): string {
  if (score === null) return "text-muted-foreground";
  if (score >= 80) return "text-green-600 dark:text-green-400";
  if (score >= 60) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

export function MeetingMetricCards({ summary }: Props) {
  const { totalMeetings, totalAssignments, totalTargets, avgScore, evaluatedCount, overdueCount } =
    summary;

  const evalPct =
    totalTargets > 0 ? Math.round((evaluatedCount / totalTargets) * 100) : 0;

  const cards = [
    {
      label: "Нийт хурал",
      value: totalMeetings.toString(),
      sub:   "target бүртгэлтэй",
      color: "text-foreground",
    },
    {
      label: "Нийт үүрэг",
      value: totalAssignments.toString(),
      sub:   "хуралд хуваарилагдсан",
      color: "text-foreground",
    },
    {
      label: "Нийт хариуцагч",
      value: totalTargets.toString(),
      sub:   "target бүртгэл",
      color: "text-foreground",
    },
    {
      label: "Дундаж оноо",
      value: avgScore !== null ? `${avgScore}` : "—",
      sub:   "үнэлэгдээгүй = 0 тооцно",
      color: scoreColor(avgScore),
    },
    {
      label: "Үнэлэгдсэн",
      value: evaluatedCount.toString(),
      sub:   `нийт ${totalTargets}-ийн ${evalPct}%`,
      color:
        evaluatedCount > 0
          ? "text-green-600 dark:text-green-400"
          : "text-muted-foreground",
    },
    {
      label: "Хугацаа хэтэрсэн",
      value: overdueCount.toString(),
      sub:   "үнэлэгдээгүй, дедлайн өнгөрсөн",
      color:
        overdueCount > 0
          ? "text-red-600 dark:text-red-400"
          : "text-green-600 dark:text-green-400",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">{c.label}</p>
          <p className={cn("mt-1 text-2xl font-bold", c.color)}>{c.value}</p>
          <p className="mt-0.5 text-xs text-muted-foreground leading-tight">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}
