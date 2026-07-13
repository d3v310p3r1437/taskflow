import { ClipboardList, CheckCircle2, Clock3, XCircle, Timer } from "lucide-react";
import type { RequestReportMetrics } from "@/server/actions/service-requests";

function msToHuman(ms: number): string {
  const h = ms / 1000 / 60 / 60;
  if (h < 24) return `${h.toFixed(1)} ц`;
  return `${(h / 24).toFixed(1)} өдөр`;
}

interface Props {
  metrics: RequestReportMetrics;
  scope:   "org" | "unit" | "self";
}

export function RequestMetricCards({ metrics, scope }: Props) {
  const totalLabel =
    scope === "self" ? "Хүлээн авсан" : "Нийт ирсэн хүсэлт";

  const cards = [
    {
      label:   totalLabel,
      value:   metrics.totalReceivedCount,
      sub:     null,
      icon:    ClipboardList,
      color:   "text-blue-500",
      bg:      "bg-blue-500/10",
    },
    {
      label:   "Гүйцэтгэсэн",
      value:   metrics.completedCount,
      sub:     "дуусгасан огноогоор",
      icon:    CheckCircle2,
      color:   "text-green-500",
      bg:      "bg-green-500/10",
    },
    {
      label:   "Гүйцэтгэж буй",
      value:   metrics.inProgressCount,
      sub:     null,
      icon:    Clock3,
      color:   "text-amber-500",
      bg:      "bg-amber-500/10",
    },
    {
      label:   "Татгалзсан",
      value:   metrics.rejectedCount,
      sub:     null,
      icon:    XCircle,
      color:   "text-red-500",
      bg:      "bg-red-500/10",
    },
    {
      label:   "Дундаж хугацаа",
      value:   metrics.avgCompletionMs !== null ? msToHuman(metrics.avgCompletionMs) : "—",
      sub:     "гүйцэтгэлд зарцуулсан",
      icon:    Timer,
      color:   "text-violet-500",
      bg:      "bg-violet-500/10",
    },
  ] as const;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
          <div className={`inline-flex rounded-lg p-2 ${c.bg}`}>
            <c.icon className={`h-5 w-5 ${c.color}`} />
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground">{c.value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{c.label}</p>
            {c.sub && (
              <p className="text-xs text-muted-foreground/70 mt-0.5">{c.sub}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
