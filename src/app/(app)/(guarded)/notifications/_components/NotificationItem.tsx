"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { timeAgo } from "@/lib/format-time";
import { markAsRead } from "@/server/actions/notifications";
import type { NotificationRow } from "@/server/actions/notifications";

const TYPE_ICON: Record<string, string> = {
  task_assigned:        "📋",
  fulfillment_approved: "✅",
  fulfillment_rejected: "❌",
  evaluation_received:  "⭐",
};

export function NotificationItem({ item }: { item: NotificationRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      if (!item.isRead) await markAsRead(item.id);
      if (item.link) router.push(item.link);
      else router.refresh();
    });
  }

  return (
    <button
      onClick={handleClick}
      disabled={pending}
      className={[
        "w-full text-left px-5 py-4 transition-colors hover:bg-muted disabled:opacity-60",
        !item.isRead ? "bg-accent/5" : "",
      ].join(" ")}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-lg leading-none">{TYPE_ICON[item.type] ?? "🔔"}</span>
        <div className="flex-1 min-w-0">
          <p className={["text-sm leading-snug", !item.isRead ? "font-semibold text-foreground" : "text-foreground"].join(" ")}>
            {item.title}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
          <p className="mt-1.5 text-xs text-muted-foreground/60">
            {timeAgo(new Date(item.createdAt))}
          </p>
        </div>
        {!item.isRead && (
          <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" />
        )}
      </div>
    </button>
  );
}
