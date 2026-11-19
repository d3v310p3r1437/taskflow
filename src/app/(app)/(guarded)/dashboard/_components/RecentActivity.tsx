import { EmptyState } from "@/components/shared";
import { Activity } from "lucide-react";
import { ubDateOf } from "@/lib/utils/tz";

export interface ActivityEntry {
  id: string;
  action: string;
  entityType: string;
  userName?: string | null;
  createdAt: Date;
}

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
  return ubDateOf(date);
}

const ENTITY_LABELS: Record<string, string> = {
  user:     "Хэрэглэгч",
  org_unit: "Нэгж",
  role:     "Үүрэг",
  position: "Албан тушаал",
};

function actionLabel(action: string, entityType: string): string {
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
          <div className="mt-1.5 flex shrink-0 flex-col items-center">
            <span className="h-2 w-2 rounded-full bg-[var(--accent)]/70" />
            {idx < entries.length - 1 && (
              <span className="mt-1 w-px flex-1 bg-border/60" style={{ minHeight: 12 }} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-foreground leading-snug">
              <span className="font-medium">{entry.userName ?? "Систем"}</span>{" "}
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
