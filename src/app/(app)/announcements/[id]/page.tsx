import { notFound } from "next/navigation";
import { Pin, Paperclip, Calendar, User } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import {
  getAnnouncementById,
  markAnnouncementRead,
} from "@/server/actions/announcements";
import {
  ANNOUNCEMENT_PRIORITY_LABELS,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  type AnnouncementPriority,
  type AnnouncementAudience,
} from "@/db/schema/announcements";
import { cn } from "@/lib/utils";
import { AnnouncementActions } from "../_components/AnnouncementActions";
import { ReadStatusSection } from "../_components/ReadStatusSection";

const PRIORITY_STYLES: Record<AnnouncementPriority, string> = {
  normal:    "bg-muted text-muted-foreground",
  important: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  urgent:    "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
};

export default async function AnnouncementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [session, perms] = await Promise.all([requireSession(), getMyPermissions()]);

  const announcement = await getAnnouncementById(id);
  if (!announcement) notFound();

  // Mark as read server-side (idempotent)
  await markAnnouncementRead(id);

  const isAuthor         = session.user.id === announcement.authorId;
  const canManage        = perms.includes("*") || perms.includes("announcement:manage");
  const isAuthorOrManage = isAuthor || canManage;

  const priorityKey = announcement.priority as AnnouncementPriority;
  const audienceKey = announcement.audienceType as AnnouncementAudience;

  return (
    <div className="space-y-6">
      <PageHeader
        title={announcement.title}
        breadcrumbs={[
          { label: "Зарлал", href: "/announcements" },
          { label: announcement.title },
        ]}
        actions={
          isAuthorOrManage ? (
            <AnnouncementActions id={id} isPinned={announcement.isPinned} />
          ) : undefined
        }
      />

      <div className="mx-auto max-w-2xl space-y-4">
        {/* Meta */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {announcement.isPinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <Pin className="h-3 w-3" />
                Тогтоосон
              </span>
            )}
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
                PRIORITY_STYLES[priorityKey],
              )}
            >
              {ANNOUNCEMENT_PRIORITY_LABELS[priorityKey]}
            </span>
            <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              {ANNOUNCEMENT_AUDIENCE_LABELS[audienceKey]}
            </span>
          </div>

          <div className="mb-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <User className="h-3.5 w-3.5" />
              {announcement.authorName}
            </span>
            <span className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {new Intl.DateTimeFormat("mn-MN", {
                year: "numeric", month: "long", day: "numeric",
              }).format(new Date(announcement.createdAt))}
            </span>
            {announcement.expiresAt && (
              <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <Calendar className="h-3.5 w-3.5" />
                Дуусах:{" "}
                {new Intl.DateTimeFormat("mn-MN", {
                  year: "numeric", month: "long", day: "numeric",
                }).format(new Date(announcement.expiresAt))}
              </span>
            )}
          </div>

          {/* Content */}
          <div className="prose prose-sm max-w-none whitespace-pre-wrap text-sm text-foreground leading-relaxed">
            {announcement.content}
          </div>

          {/* Attachment */}
          {announcement.attachmentUrl && (
            <div className="mt-4 border-t border-border pt-4">
              <a
                href={announcement.attachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-primary hover:bg-muted transition-colors"
              >
                <Paperclip className="h-3.5 w-3.5" />
                {announcement.attachmentUrl.split("/").pop() || "Хавсралт"}
              </a>
            </div>
          )}
        </div>

        {/* Read status — only for author or managers */}
        {isAuthorOrManage && (
          <ReadStatusSection announcementId={id} />
        )}
      </div>
    </div>
  );
}
