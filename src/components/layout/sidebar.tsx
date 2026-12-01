"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleUser, GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/components/providers/permissions-provider";
import { navGroups, settingsItem, type NavItem } from "@/lib/navigation/nav-config";
import { activeNavHref } from "@/lib/navigation/active";

interface SidebarProps {
  orgName: string | null;
  orgLogoUrl: string | null;
  hrPendingCount?: number;
  unreadAnnouncementCount?: number;
  unreadLetterCount?: number;
  unreadRequestCount?: number;
  restrictedMode?: boolean;
  complianceLocked?: boolean;
  quizTakerMode?: boolean;
  /** "desktop" (анхны, ханан дэх суурин самбар) эсвэл "drawer" (mobile Sheet дотор). */
  variant?: "desktop" | "drawer";
  /** drawer variant дээр Link дарахад drawer-г хаах callback. */
  onNavigate?: () => void;
}

export function Sidebar({ orgName, orgLogoUrl, hrPendingCount = 0, unreadAnnouncementCount = 0, unreadLetterCount = 0, unreadRequestCount = 0, restrictedMode = false, complianceLocked = false, quizTakerMode = false, variant = "desktop", onNavigate }: SidebarProps) {
  const isDrawer = variant === "drawer";
  const [collapsedState, setCollapsed] = useState(false);
  const collapsed = isDrawer ? false : collapsedState;
  const pathname = usePathname();
  const router = useRouter();
  const perms = usePermissions();

  const canSee = ({ permission, anyPermission }: NavItem) => {
    if (perms.includes("*")) return true;
    if (anyPermission) return anyPermission.some((p) => perms.includes(p));
    if (permission) return perms.includes(permission);
    return true;
  };

  // PHASE6 6.0: the most specific visible item wins (replaces per-route exclusion lists)
  const activeHref = activeNavHref(pathname, [...navGroups.flatMap((g) => g.items), settingsItem].filter(canSee).map((i) => i.href));

  const renderItem = (item: NavItem) => {
    const active = item.href === activeHref;
    const Icon = item.icon;
    const badge =
      (item.href === "/hr" && hrPendingCount > 0)
        ? hrPendingCount
        : (item.href === "/announcements" && unreadAnnouncementCount > 0)
        ? unreadAnnouncementCount
        : (item.href === "/letters" && unreadLetterCount > 0)
        ? unreadLetterCount
        : (item.href === "/requests" && unreadRequestCount > 0)
        ? unreadRequestCount
        : 0;

    return (
      <Link
        key={item.href}
        href={item.href}
        // PLAT-004 (8.2): viewport prefetch re-rendered the (app) layout for every visible item
        // (36 server renders per page view). Prefetch on intent instead.
        prefetch={false}
        onMouseEnter={() => router.prefetch(item.href)}
        onFocus={() => router.prefetch(item.href)}
        onTouchStart={() => router.prefetch(item.href)} // touch has no hover: prefetch on touch-down
        title={collapsed ? item.label : undefined}
        onClick={onNavigate}
        className={cn(
          "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-all duration-150",
          active
            // 9.2 (axe): label in foreground — brand primary is ≥4.5:1 on the page background, not on its own tint
            ? "bg-primary/10 text-foreground font-semibold"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
      >
        <Icon
          className={cn(
            "h-4 w-4 shrink-0 transition-colors",
            active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
          )}
        />
        {!collapsed && (
          <>
            <span className="flex-1 leading-none">{item.label}</span>
            {badge > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                {badge > 99 ? "99+" : badge}
              </span>
            )}
          </>
        )}
        {collapsed && badge > 0 && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />
        )}
      </Link>
    );
  };

  const orgInitial = orgName ? orgName.charAt(0).toUpperCase() : "T";

  return (
    <aside
      className={cn(
        "relative flex h-full flex-col bg-card",
        isDrawer
          ? "w-full"
          : cn(
              "hidden md:flex border-r border-border transition-all duration-300",
              collapsed ? "w-[72px]" : "w-64"
            )
      )}
    >
      {/* Org identity */}
      <div
        className={cn(
          "flex h-16 items-center border-b border-border overflow-hidden",
          collapsed ? "justify-center px-0" : "px-4 gap-3"
        )}
      >
        {orgLogoUrl ? (
          <img
            src={orgLogoUrl}
            alt={orgName ?? "Лого"}
            className="h-9 w-9 shrink-0 rounded-xl object-contain"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-sm">
            {orgInitial}
          </div>
        )}
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-foreground leading-snug">
              {orgName ?? "TaskFlow"}
            </p>
            <p className="text-[10px] text-muted-foreground leading-none mt-0.5">Удирдлагын систем</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {(restrictedMode
          ? [{ label: undefined, items: [{ href: "/my-profile", label: "Миний профайл", icon: CircleUser }] }] as typeof navGroups
          : quizTakerMode
          ? [{ label: undefined, items: [{ href: "/quiz", label: "Миний тест", icon: GraduationCap }] }] as typeof navGroups
          : complianceLocked
          ? [{ label: undefined, items: [{ href: "/quiz", label: "Заавал тест", icon: GraduationCap }] }] as typeof navGroups
          : navGroups
        ).map((group, gi) => {
          const visibleItems = group.items.filter(canSee);
          if (visibleItems.length === 0) return null;
          return (
            <div key={gi}>
              {group.label && !collapsed && (
                <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground select-none">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {visibleItems.map(renderItem)}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Settings pinned at bottom */}
      {!restrictedMode && !complianceLocked && !quizTakerMode && (
        <div className="border-t border-border px-2 py-2">
          {renderItem(settingsItem)}
        </div>
      )}

      {/* Collapse toggle — зөвхөн desktop суурин самбарт */}
      {!isDrawer && (
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="absolute -right-3 top-[72px] flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm hover:text-foreground hover:bg-muted transition-colors"
          aria-label={collapsed ? "Дэлгэх" : "Хураах"}
        >
          {collapsed ? (
            <ChevronRight className="h-3 w-3" />
          ) : (
            <ChevronLeft className="h-3 w-3" />
          )}
        </button>
      )}
    </aside>
  );
}
