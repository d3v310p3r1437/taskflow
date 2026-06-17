import { Eye, EyeOff, Users } from "lucide-react";
import { getAnnouncementReadStatus } from "@/server/actions/announcements";

interface Props {
  announcementId: string;
}

export async function ReadStatusSection({ announcementId }: Props) {
  const status = await getAnnouncementReadStatus(announcementId);
  if (!status) return null;

  const { totalRecipients, readCount, readPct, readList, unreadList } = status;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold text-foreground">Уншсан байдал</span>
        </div>
        <span className="text-xs text-muted-foreground">
          {readCount}/{totalRecipients} · {readPct}%
        </span>
      </div>

      {/* Progress bar */}
      <div className="px-5 pt-3 pb-1">
        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${readPct}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {/* Read list */}
        <div className="p-5">
          <div className="mb-2 flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
            <span className="text-xs font-semibold text-green-700 dark:text-green-400">
              Уншсан ({readCount})
            </span>
          </div>
          {readList.length === 0 ? (
            <p className="text-xs text-muted-foreground">Одоохондоо хэн ч уншаагүй байна.</p>
          ) : (
            <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {readList.map((u) => (
                <li key={u.userId} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-foreground truncate">{u.name}</span>
                  {u.readAt && (
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {new Intl.DateTimeFormat("mn-MN", {
                        month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
                      }).format(new Date(u.readAt))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Unread list */}
        <div className="p-5">
          <div className="mb-2 flex items-center gap-1.5">
            <EyeOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Уншаагүй ({unreadList.length})
            </span>
          </div>
          {unreadList.length === 0 ? (
            <p className="text-xs text-muted-foreground">Бүгд уншсан байна.</p>
          ) : (
            <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {unreadList.map((u) => (
                <li key={u.userId}>
                  <span className="text-xs text-foreground">{u.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
