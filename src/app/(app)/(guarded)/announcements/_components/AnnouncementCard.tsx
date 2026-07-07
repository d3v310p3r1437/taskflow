"use client";

import Link from "next/link";
import { Pin, Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/shared";
import type { StatusVariant } from "@/components/shared";
import {
  ANNOUNCEMENT_PRIORITY_LABELS,
  type AnnouncementPriority,
} from "@/db/schema/announcements";
import type { AnnouncementRow } from "@/server/actions/announcements";

const PRIORITY_VARIANT: Record<AnnouncementPriority, StatusVariant> = {
  normal:    "neutral",
  important: "warning",
  urgent:    "danger",
};

interface Props {
  announcement: AnnouncementRow;
}

export function AnnouncementCard({ announcement }: Props) {
  const {
    id, title, content, priority, isPinned, createdAt, authorName,
    isRead, attachmentUrl,
  } = announcement;

  const priorityKey = priority as AnnouncementPriority;

  return (
    <Link
      href={`/announcements/${id}`}
      className={cn(
        "group block rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:shadow-md hover:border-primary/30",
        !isRead && "border-l-4 border-l-primary",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {/* Unread dot */}
          {!isRead && (
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
          )}
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              {isPinned && (
                <Pin className="h-3.5 w-3.5 shrink-0 text-primary" />
              )}
              <StatusBadge
                variant={PRIORITY_VARIANT[priorityKey]}
                label={ANNOUNCEMENT_PRIORITY_LABELS[priorityKey]}
              />
            </div>
            <p className={cn("text-sm font-semibold leading-snug text-foreground", isRead && "font-medium text-muted-foreground")}>
              {title}
            </p>
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
              {content}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          {attachmentUrl && (
            <Paperclip className="mb-1 ml-auto h-3.5 w-3.5 text-muted-foreground" />
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span>{authorName}</span>
        <span>·</span>
        <span>
          {new Intl.DateTimeFormat("mn-MN", {
            year: "numeric", month: "short", day: "numeric",
          }).format(new Date(createdAt))}
        </span>
      </div>
    </Link>
  );
}
