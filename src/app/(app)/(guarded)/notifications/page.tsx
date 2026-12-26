import Link from "next/link";
import { Bell, BellRing } from "lucide-react";
import { pushConfig } from "@/lib/push/send";
import { getMyNotifications, getMyNotificationCount, getUnreadCount } from "@/server/actions/notifications";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pager } from "@/components/shared/Pager";
import { MarkAllReadButton } from "./_components/MarkAllReadButton";
import { NotificationItem } from "./_components/NotificationItem";

const PAGE_SIZE = 50;

interface Props {
  searchParams: Promise<{ page?: string | string[] }>;
}

// PERF-002 / D-40: 50 per page in the DB (previously the latest 100, no paging); the unread
// count is the real total, not "unread among the loaded rows".
export default async function NotificationsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const requested = Math.max(1, parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);

  const [total, unreadCount] = await Promise.all([getMyNotificationCount(), getUnreadCount()]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, totalPages);
  const items = await getMyNotifications(PAGE_SIZE, (page - 1) * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Мэдэгдлүүд"
        description={unreadCount > 0 ? `${unreadCount} уншаагүй мэдэгдэл байна` : "Бүх мэдэгдэл уншигдсан"}
        actions={
          <div className="flex flex-wrap gap-2">
            {pushConfig() && <Link href="/notifications/settings" className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><BellRing className="h-4 w-4" aria-hidden />Утасны мэдэгдэл</Link>}
            {unreadCount > 0 && <MarkAllReadButton />}
          </div>
        }
      />

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <Bell className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <p className="text-muted-foreground">Мэдэгдэл байхгүй байна</p>
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-border divide-y divide-border">
            {items.map((item) => (
              <NotificationItem key={item.id} item={item} />
            ))}
          </div>
          <Pager page={page} totalPages={totalPages} basePath="/notifications" />
        </>
      )}
    </div>
  );
}
