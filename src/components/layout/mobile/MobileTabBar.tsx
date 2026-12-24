"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUser, GraduationCap, Home, LayoutGrid, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTotalUnread } from "@/components/chat/ChatProvider";
import { useModules, usePermissions } from "@/components/providers/permissions-provider";
import { matchesPath } from "@/lib/navigation/active";
import { isImmersivePath, mobileTabs } from "@/lib/navigation/mobile";
import type { NavItem } from "@/lib/navigation/nav-config";

const itemClass = "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** Which single page a restricted person may use; null: the normal bar. */
export type RestrictedHome = "profile" | "quiz" | null;
const RESTRICTED: Record<"profile" | "quiz", NavItem> = {
  profile: { href: "/my-profile", label: "Миний профайл", icon: CircleUser },
  quiz: { href: "/quiz", label: "Миний тест", icon: GraduationCap },
};

/** Bottom bar of the phone layout (below md). In the page flow, so nothing hides behind it. */
export function MobileTabBar({ restricted, menuBadge, onAdd, onMenu }: { restricted: RestrictedHome; menuBadge: boolean; onAdd: () => void; onMenu: () => void }) {
  const pathname = usePathname();
  const perms = usePermissions();
  const modules = useModules();
  const unread = useTotalUnread();
  if (isImmersivePath(pathname)) return null;

  const tabs = restricted ? [] : mobileTabs(perms, modules);
  const link = (item: NavItem) => {
    const Icon = item.icon;
    const active = matchesPath(pathname, item.href);
    const badge = item.href === "/chat" ? unread : 0;
    return (
      <Link key={item.href} href={item.href} prefetch={false} aria-current={active ? "page" : undefined}
        className={cn(itemClass, active ? "text-foreground" : "text-muted-foreground")}>
        <span className="relative">
          <Icon className={cn("h-6 w-6", active && "text-primary")} aria-hidden />
          {badge > 0 && (
            <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
              {badge > 99 ? "99+" : badge}<span className="sr-only"> уншаагүй</span>
            </span>
          )}
        </span>
        {item.label}
      </Link>
    );
  };

  return (
    <nav aria-label="Үндсэн цэс" data-testid="mobile-tab-bar" className="flex shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {link(restricted ? RESTRICTED[restricted] : { href: "/dashboard", label: "Нүүр", icon: Home })}
      {tabs[0] && link(tabs[0])}
      {!restricted && (
        <button type="button" onClick={onAdd} aria-haspopup="dialog" className={cn(itemClass, "text-muted-foreground")}>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground"><Plus className="h-5 w-5" aria-hidden /></span>
          <span className="sr-only">Шинэ хүсэлт, мэдээлэл</span>
        </button>
      )}
      {tabs[1] && link(tabs[1])}
      <button type="button" onClick={onMenu} aria-haspopup="dialog" className={cn(itemClass, "text-muted-foreground")}>
        <span className="relative">
          <LayoutGrid className="h-6 w-6" aria-hidden />
          {menuBadge && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive"><span className="sr-only">Шинэ зүйл байна</span></span>}
        </span>
        Цэс
      </button>
    </nav>
  );
}
