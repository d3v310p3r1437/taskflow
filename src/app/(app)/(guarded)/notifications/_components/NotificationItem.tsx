"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { timeAgo } from "@/lib/format-time";
import { markAsRead } from "@/server/actions/notifications";
import type { NotificationRow } from "@/server/actions/notifications";
import { UnreadDot } from "@/components/shared/UnreadDot";

const TYPE_ICON: Record<string, string> = {
  task_assigned:        "📋",
  fulfillment_approved: "✅",
  fulfillment_rejected: "❌",
  evaluation_received:  "⭐",
};

export function NotificationItem({ item }: { item: NotificationRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [isRead, setIsRead] = useState(item.isRead);

  function handleClick() {
    startTransition(async () => {
      if (!isRead) await markAsRead(item.id);
      if (item.link) router.push(item.link);
      else router.refresh();
    });
  }

  // U-12: mark read from the dot without opening the notification
  async function handleReadOnly() {
    setIsRead(true);
    const result = await markAsRead(item.id);
    if (!result.ok) { setIsRead(false); toast.error(result.error); return; }
    router.refresh(); // unread counters in the header / tabs
  }

  return (
    <div className="relative">
      <button
        onClick={handleClick}
        disabled={pending}
        className={[
          "w-full text-left px-5 py-4 pr-12 transition-colors hover:bg-muted disabled:opacity-60",
          !isRead ? "bg-accent/5" : "",
        ].join(" ")}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 text-lg leading-none">{TYPE_ICON[item.type] ?? "🔔"}</span>
          <div className="flex-1 min-w-0">
            <p className={["text-sm leading-snug", !isRead ? "font-semibold text-foreground" : "text-foreground"].join(" ")}>
              {item.title}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {timeAgo(new Date(item.createdAt))}
            </p>
          </div>
        </div>
      </button>
      {!isRead && <UnreadDot onRead={handleReadOnly} className="absolute right-4 top-4" />}
    </div>
  );
}
