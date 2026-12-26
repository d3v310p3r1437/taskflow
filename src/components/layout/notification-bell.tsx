"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { timeAgo } from "@/lib/format-time";
import { useVisibleSignal, isNotificationKind } from "@/lib/notifications/live";
import {
  getMyNotifications,
  getUnreadCount,
  markAllAsRead,
  markAsRead,
  type NotificationRow,
} from "@/server/actions/notifications";
import { setIconCount } from "@/lib/pwa/push";
import { UnreadDot } from "@/components/shared/UnreadDot";
import { useIsPathEnabled } from "@/components/providers/permissions-provider";

const TYPE_ICON: Record<string, string> = {
  task_assigned:        "📋",
  fulfillment_approved: "✅",
  fulfillment_rejected: "❌",
  evaluation_received:  "⭐",
};

export function NotificationBell() {
  const router = useRouter();
  const isPathEnabled = useIsPathEnabled();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const n = await getUnreadCount();
      setCount(n);
    } catch {}
  }, []);

  useEffect(() => {
    refreshCount();
    const id = setInterval(refreshCount, 60_000);
    return () => clearInterval(id);
  }, [refreshCount]);

  // A notification was just written for this user — update the badge (and an open list) now,
  // not at the next poll. Debounced; a hidden tab catches up when shown.
  useVisibleSignal(isNotificationKind, () => {
    void refreshCount();
    if (open) void getMyNotifications(20).then(setItems).catch(() => {});
  }, { delayMs: 300, jitterMs: 0 });

  useEffect(() => { setIconCount(count); }, [count]);

  // Close on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  async function handleOpen() {
    if (open) { setOpen(false); return; }
    setOpen(true);
    setLoading(true);
    try {
      const rows = await getMyNotifications(20);
      setItems(rows);
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkOne(id: string, link: string | null) {
    const wasUnread = items.some((n) => n.id === id && !n.isRead);
    if (wasUnread) await markAsRead(id).catch(() => null);
    setItems((prev) => prev.map((n) => n.id === id ? { ...n, isRead: true } : n));
    if (wasUnread) setCount((c) => Math.max(0, c - 1));
    setOpen(false);
    // RM-23: an old notification may point into a module switched off since
    if (link) router.push(isPathEnabled(link) ? link : "/module-disabled");
  }

  // U-12: mark read from the unread dot without opening the notification
  async function handleReadOnly(id: string) {
    setItems((prev) => prev.map((n) => n.id === id ? { ...n, isRead: true } : n));
    setCount((c) => Math.max(0, c - 1));
    const result = await markAsRead(id).catch(() => null);
    if (!result?.ok) {
      setItems((prev) => prev.map((n) => n.id === id ? { ...n, isRead: false } : n));
      setCount((c) => c + 1);
    }
  }

  async function handleMarkAll() {
    await markAllAsRead();
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setCount(0);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleOpen}
        className="relative flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label={count > 0 ? `Мэдэгдэл, уншаагүй ${count > 99 ? "99+" : count}` : "Мэдэгдэл"} // UI-003
      >
        <Bell className="h-4 w-4" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-danger-foreground">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-lg">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-sm font-semibold text-foreground">Мэдэгдэл</span>
            <div className="flex items-center gap-2">
              {count > 0 && (
                <button
                  onClick={handleMarkAll}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Бүгдийг уншсан болгох
                </button>
              )}
              <button
                onClick={() => { setOpen(false); router.push("/notifications"); }}
                className="text-xs text-accent hover:underline"
              >
                Бүгдийг харах
              </button>
            </div>
          </div>

          {/* List */}
          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                Уншиж байна...
              </div>
            ) : items.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                Мэдэгдэл байхгүй
              </div>
            ) : (
              items.map((item) => (
                <div key={item.id} className="relative border-b border-border last:border-0">
                <button
                  onClick={() => handleMarkOne(item.id, item.link)}
                  className={[
                    "w-full text-left px-4 py-3 pr-10 transition-colors hover:bg-muted",
                    !item.isRead ? "bg-accent/5" : "",
                  ].join(" ")}
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 text-sm leading-none">
                      {TYPE_ICON[item.type] ?? "🔔"}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={["text-sm leading-snug", !item.isRead ? "font-semibold text-foreground" : "text-foreground"].join(" ")}>
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{item.body}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        {timeAgo(new Date(item.createdAt))}
                      </p>
                    </div>
                  </div>
                </button>
                {!item.isRead && (
                  <UnreadDot onRead={() => handleReadOnly(item.id)} className="absolute right-2 top-2.5" />
                )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
