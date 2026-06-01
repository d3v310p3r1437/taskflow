import { Bell } from "lucide-react";
import { getMyNotifications } from "@/server/actions/notifications";
import { PageHeader } from "@/components/shared/PageHeader";
import { MarkAllReadButton } from "./_components/MarkAllReadButton";
import { NotificationItem } from "./_components/NotificationItem";

export default async function NotificationsPage() {
  const items = await getMyNotifications(100);
  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Мэдэгдлүүд"
        description={unreadCount > 0 ? `${unreadCount} уншаагүй мэдэгдэл байна` : "Бүх мэдэгдэл уншигдсан"}
        actions={unreadCount > 0 ? <MarkAllReadButton /> : undefined}
      />

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <Bell className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <p className="text-muted-foreground">Мэдэгдэл байхгүй байна</p>
        </div>
      ) : (
        <div className="rounded-lg border border-border divide-y divide-border">
          {items.map((item) => (
            <NotificationItem key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
