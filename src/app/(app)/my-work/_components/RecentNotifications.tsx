import Link from "next/link";
import { Bell } from "lucide-react";
import { timeAgo } from "@/lib/format-time";
import type { MyWorkNotification } from "@/server/actions/my-work";

interface Props {
  notifications: MyWorkNotification[];
}

export function RecentNotifications({ notifications }: Props) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
          Уншаагүй мэдэгдэл
          {notifications.length > 0 && (
            <span className="ml-2 font-normal normal-case text-muted-foreground">
              ({notifications.length})
            </span>
          )}
        </h2>
        <Link
          href="/notifications"
          className="text-xs text-primary hover:underline"
        >
          Бүгдийг харах →
        </Link>
      </div>

      {notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card py-8 text-center">
          <Bell className="h-6 w-6 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            Уншаагүй мэдэгдэл байхгүй байна
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {notifications.map((n) => {
            const inner = (
              <div className="px-4 py-3">
                <p className="text-sm font-medium text-foreground">{n.title}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {n.body}
                </p>
                <p className="mt-1 text-xs text-muted-foreground/70">
                  {timeAgo(n.createdAt)}
                </p>
              </div>
            );

            return n.link ? (
              <Link
                key={n.id}
                href={n.link}
                className="block transition-colors hover:bg-muted/50"
              >
                {inner}
              </Link>
            ) : (
              <div key={n.id}>{inner}</div>
            );
          })}
        </div>
      )}
    </section>
  );
}
