import { Megaphone } from "lucide-react";
import { getMyAnnouncements } from "@/server/actions/announcements";
import { AnnouncementCard } from "./AnnouncementCard";

export async function AnnouncementsFeedTab() {
  const announcements = await getMyAnnouncements();
  const pinned  = announcements.filter((a) => a.isPinned);
  const rest    = announcements.filter((a) => !a.isPinned);
  const unreadCount = announcements.filter((a) => !a.isRead).length;

  return (
    <div className="space-y-6">
      {unreadCount > 0 && (
        <p className="text-sm text-muted-foreground">{unreadCount} уншаагүй зарлал байна</p>
      )}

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
