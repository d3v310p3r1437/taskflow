import Link from "next/link";
import { Plus, Megaphone } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getMyPermissions } from "@/lib/rbac";
import { getMyAnnouncements } from "@/server/actions/announcements";
import { AnnouncementCard } from "./_components/AnnouncementCard";

export default async function AnnouncementsPage() {
  await requireSession();
  const [announcements, permissions] = await Promise.all([
    getMyAnnouncements(),
    getMyPermissions(),
  ]);

  const canManage = permissions.includes("*") || permissions.includes("announcement:manage") || permissions.includes("announcement:manage:unit");

  const pinned  = announcements.filter((a) => a.isPinned);
  const rest    = announcements.filter((a) => !a.isPinned);
  const unreadCount = announcements.filter((a) => !a.isRead).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Зарлал"
        description={
          unreadCount > 0
            ? `${unreadCount} уншаагүй зарлал байна`
            : "Байгууллагын мэдэгдэл, зарлалууд"
        }
        actions={
          canManage ? (
            <div className="flex items-center gap-2">
              <Link
                href="/announcements/manage"
                className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Удирдах
              </Link>
              <Link
                href="/announcements/new"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                Зарлал үүсгэх
              </Link>
            </div>
          ) : undefined
        }
      />

      {announcements.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <Megaphone className="mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="text-sm font-medium text-muted-foreground">Зарлал байхгүй байна</p>
          <p className="mt-1 text-xs text-muted-foreground/60">Таньд чиглэсэн зарлал гарвал энд харагдана</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Pinned */}
          {pinned.length > 0 && (
            <section>
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
                Тогтоосон
              </p>
              <div className="space-y-3">
                {pinned.map((a) => (
                  <AnnouncementCard key={a.id} announcement={a} />
                ))}
              </div>
            </section>
          )}

          {/* Rest */}
          {rest.length > 0 && (
            <section>
              {pinned.length > 0 && (
                <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
                  Бусад зарлалууд
                </p>
              )}
              <div className="space-y-3">
                {rest.map((a) => (
                  <AnnouncementCard key={a.id} announcement={a} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
