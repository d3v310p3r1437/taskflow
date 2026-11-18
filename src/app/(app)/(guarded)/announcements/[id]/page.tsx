import { notFound } from "next/navigation";
import { Pin, Paperclip, Calendar, User } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/shared";
import type { StatusVariant } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import {
  getAnnouncementById,
  checkCanReact,
  getReactionSummary,
} from "@/server/actions/announcements";
import {
  ANNOUNCEMENT_PRIORITY_LABELS,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  type AnnouncementPriority,
  type AnnouncementAudience,
} from "@/db/schema/announcements";
import { AnnouncementActions } from "../_components/AnnouncementActions";
import { ReadStatusSection } from "../_components/ReadStatusSection";
import { AnnouncementReactionsBar } from "../_components/AnnouncementReactionsBar";
import { ReactionDetailsSection } from "../_components/ReactionDetailsSection";
import { MarkAnnouncementRead } from "../_components/MarkAnnouncementRead";

const PRIORITY_VARIANT: Record<AnnouncementPriority, StatusVariant> = {
  normal:    "neutral",
  important: "warning",
  urgent:    "danger",
};

export default async function AnnouncementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [session, perms, announcement] = await Promise.all([
    requireSession(),
    getMyPermissions(),
    getAnnouncementById(id),
  ]);

  if (!announcement) notFound();

  const [canReact, reactionSummary] = await Promise.all([
    checkCanReact(id),
    getReactionSummary(id),
  ]);

  const isAuthor         = session.user.id === announcement.authorId;
  // Товч л харуулна — эрх (D-29 нэгжийн хүрээ г.м.)-ийг server action бүр шалгана.
  const canManage        = perms.includes("*") || perms.includes("announcement:manage") || perms.includes("announcement:manage:unit");
  const isAuthorOrManage = isAuthor || canManage;

  const priorityKey = announcement.priority as AnnouncementPriority;
  const audienceKey = announcement.audienceType as AnnouncementAudience;

  return (
    <div className="space-y-6">
      {!announcement.isRead && <MarkAnnouncementRead announcementId={id} />}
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
        {/* Meta + content */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {announcement.isPinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <Pin className="h-3 w-3" />
                Тогтоосон
              </span>
            )}
            <StatusBadge
              variant={PRIORITY_VARIANT[priorityKey]}
              label={ANNOUNCEMENT_PRIORITY_LABELS[priorityKey]}
            />
            <StatusBadge variant="neutral" label={ANNOUNCEMENT_AUDIENCE_LABELS[audienceKey]} />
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

          <div className="prose prose-sm max-w-none whitespace-pre-wrap text-sm text-foreground leading-relaxed">
            {announcement.content}
          </div>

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

        {/* Reaction bar — all users */}
        <AnnouncementReactionsBar
          announcementId={id}
          initialSummary={reactionSummary}
          canReact={canReact}
        />

        {/* Read status + reaction details — author or managers only */}
        {isAuthorOrManage && (
          <>
            <ReadStatusSection announcementId={id} />
            <ReactionDetailsSection announcementId={id} />
          </>
        )}
      </div>
    </div>
  );
}
