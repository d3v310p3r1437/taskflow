import { EmptyState } from "@/components/shared";
import { Activity } from "lucide-react";
import type { ActivityEntry } from "@/server/actions/dashboard";

const ACTION_LABELS: Record<string, string> = {
  "plan.reopen":          "Төлөвлөгөө дахин нээв",
  "task.create":          "Даалгавар үүсгэв",
  "task.status":          "Даалгаврын статус өөрчлөв",
  "task.progress":        "Гүйцэтгэлийн явц тайлагнав",
  "fulfillment.create":   "Биелэлт бүртгэв",
  "fulfillment.update":   "Биелэлт засав",
  "fulfillment.submit":   "Биелэлт илгээв",
  "fulfillment.approve":  "Биелэлт баталгаажуулав",
  "fulfillment.reject":   "Биелэлт татгалзав",
  "evaluation.create":    "Үнэлгээ бичив",
  "evaluation.update":    "Үнэлгээ шинэчлэв",
  "evaluation.finalize":  "Үнэлгээ эцэслэв",
  "evaluation.reopen":    "Үнэлгээ дахин нээв",
};

const ENTITY_LABELS: Record<string, string> = {
  plan:        "Төлөвлөгөө",
  plan_item:   "Зорилт",
  task:        "Даалгавар",
  fulfillment: "Биелэлт",
  evaluation:  "Үнэлгээ",
  user:        "Хэрэглэгч",
  org_unit:    "Нэгж",
  role:        "Үүрэг",
};

function formatRelative(date: Date): string {
  const now = Date.now();
  const diff = now - new Date(date).getTime();
  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(diff / 3_600_000);
  const days = Math.floor(diff / 86_400_000);
  if (minutes < 1) return "Дөнгөж сая";
  if (minutes < 60) return `${minutes} минутын өмнө`;
  if (hours < 24) return `${hours} цагийн өмнө`;
  if (days < 7) return `${days} өдрийн өмнө`;
  return new Date(date).toLocaleDateString("mn-MN");
}

function actionLabel(action: string, entityType: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const entity = ENTITY_LABELS[entityType] ?? entityType;
  if (action.endsWith(".create")) return `${entity} үүсгэв`;
  if (action.endsWith(".update")) return `${entity} засав`;
  if (action.endsWith(".delete")) return `${entity} устгав`;
  return action;
}

interface Props {
  entries: ActivityEntry[];
}

export function RecentActivity({ entries }: Props) {
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="Үйл явдал байхгүй"
        description="Одоогоор бүртгэгдсэн үйл явдал байхгүй байна."
      />
    );
  }

  return (
    <ul className="space-y-1">
      {entries.map((entry, idx) => (
        <li
          key={entry.id}
          className="flex items-start gap-3 py-2.5 border-b border-border/60 last:border-0"
        >
          {/* Timeline dot */}
          <div className="mt-1.5 flex shrink-0 flex-col items-center">
            <span className="h-2 w-2 rounded-full bg-[var(--accent)]/70" />
            {idx < entries.length - 1 && (
              <span className="mt-1 w-px flex-1 bg-border/60" style={{ minHeight: 12 }} />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm text-foreground leading-snug">
              <span className="font-medium">
                {entry.userName ?? "Систем"}
              </span>{" "}
              <span className="text-muted-foreground">
                {actionLabel(entry.action, entry.entityType)}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground/70">
              {formatRelative(entry.createdAt)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
