import Link from "next/link";
import { Pencil, Pin, Users, Calendar, ClipboardList } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requirePermission } from "@/lib/rbac";
import { guard } from "@/lib/rbac";
import { listManagedAnnouncements } from "@/server/actions/announcements";
import {
  ANNOUNCEMENT_PRIORITY_LABELS,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  type AnnouncementPriority,
  type AnnouncementAudience,
} from "@/db/schema/announcements";
import { cn } from "@/lib/utils";

const PRIORITY_STYLES: Record<AnnouncementPriority, string> = {
  normal:    "bg-muted text-muted-foreground",
  important: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  urgent:    "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
};

export default async function ManageAnnouncementsPage() {
  await guard(requirePermission("announcement:manage"));

  const rows = await listManagedAnnouncements();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Зарлал удирдах"
        description={`Нийт ${rows.length} зарлал`}
        breadcrumbs={[
          { label: "Зарлал", href: "/announcements" },
          { label: "Удирдах" },
        ]}
        actions={
          <Link
            href="/announcements/new"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Зарлал үүсгэх
          </Link>
        }
      />

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <ClipboardList className="mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="text-sm font-medium text-muted-foreground">Зарлал байхгүй байна</p>
          <p className="mt-1 text-xs text-muted-foreground/60">Эхний зарлалаа үүсгэнэ үү</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30 text-left">
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground">Гарчиг</th>
                <th className="hidden px-4 py-3 text-xs font-semibold text-muted-foreground sm:table-cell">Хүлээн авагч</th>
                <th className="hidden px-4 py-3 text-xs font-semibold text-muted-foreground md:table-cell">Огноо</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground text-right">Уншсан</th>
                <th className="px-4 py-3 text-xs font-semibold text-muted-foreground text-right">Үйлдэл</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => {
                const priorityKey  = row.priority as AnnouncementPriority;
                const audienceKey  = row.audienceType as AnnouncementAudience;
                const isExpired    = row.expiresAt ? new Date(row.expiresAt) < new Date() : false;

                return (
                  <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                    {/* Title + badges */}
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        {row.isPinned && (
                          <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-foreground truncate max-w-xs">{row.title}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                PRIORITY_STYLES[priorityKey],
                              )}
                            >
                              {ANNOUNCEMENT_PRIORITY_LABELS[priorityKey]}
                            </span>
                            {isExpired && (
                              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                                Дууссан
                              </span>
                            )}
                            {/* Audience — shown inline on small screens */}
                            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground sm:hidden">
                              <Users className="h-3 w-3" />
                              {ANNOUNCEMENT_AUDIENCE_LABELS[audienceKey]}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Audience */}
                    <td className="hidden px-4 py-3 sm:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Users className="h-3.5 w-3.5" />
                        {ANNOUNCEMENT_AUDIENCE_LABELS[audienceKey]}
                      </span>
                    </td>

                    {/* Date */}
                    <td className="hidden px-4 py-3 md:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Intl.DateTimeFormat("mn-MN", {
                          year: "numeric", month: "short", day: "numeric",
                        }).format(new Date(row.createdAt))}
                      </span>
                    </td>

                    {/* Read count */}
                    <td className="px-4 py-3 text-right">
                      <span className="text-xs text-muted-foreground">
                        {row.readCount} уншсан
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/announcements/${row.id}/edit`}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      >
                        <Pencil className="h-3 w-3" />
                        Засах
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
