"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  LayoutGrid,
  Settings,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  Shield,
  ClipboardList,
  CheckSquare,
  FileBarChart2,
  Award,
  CalendarDays,
  UserCheck,
  ListChecks,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/components/providers/permissions-provider";

type NavItem = {
  href: string;
  label: string;
  icon: React.ElementType;
  permission?: string;
};

type NavGroup = {
  label?: string;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    items: [
      { href: "/dashboard", label: "Хяналтын самбар", icon: LayoutDashboard },
      { href: "/my-work",   label: "Миний ажил",       icon: UserCheck },
    ],
  },
  {
    label: "УДИРДЛАГА",
    items: [
      { href: "/organizations", label: "Байгууллагууд",   icon: Building2,     permission: "organizations:list" },
      { href: "/units",         label: "Нэгжийн бүтэц",  icon: LayoutGrid,    permission: "units:list" },
      { href: "/positions",     label: "Албан тушаалууд", icon: Briefcase,     permission: "positions:list" },
      { href: "/users",         label: "Хэрэглэгчид",    icon: Users,         permission: "users:list" },
      { href: "/roles",         label: "Дүрүүд",         icon: Shield,        permission: "roles:list" },
    ],
  },
  {
    label: "АЖИЛ",
    items: [
      { href: "/plans",    label: "Төлөвлөгөөнүүд",  icon: ClipboardList, permission: "plans:list" },
      { href: "/tasks",    label: "Даалгаврууд",      icon: CheckSquare,   permission: "tasks:list" },
      { href: "/meetings",      label: "Хурлууд",          icon: CalendarDays,  permission: "meetings:list" },
      { href: "/meeting-tasks", label: "Хурлын үүрэг",    icon: ListChecks,    permission: "tasks:list" },
    ],
  },
  {
    label: "ҮНЭЛГЭЭ БА ТАЙЛАН",
    items: [
      { href: "/evaluations", label: "Нийлмэл үнэлгээ", icon: Award,        permission: "evaluations:list" },
      { href: "/reports",     label: "Тайлан",           icon: FileBarChart2, permission: "reports:view" },
    ],
  },
];

const settingsItem: NavItem = {
  href: "/settings",
  label: "Тохиргоо",
  icon: Settings,
  permission: "evaluation-config:read",
};

interface SidebarProps {
  orgName: string | null;
  orgLogoUrl: string | null;
}

export function Sidebar({ orgName, orgLogoUrl }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const perms = usePermissions();

  const canSee = ({ permission }: NavItem) =>
    !permission || perms.includes("*") || perms.includes(permission);

  const renderItem = (item: NavItem) => {
    const active = pathname.startsWith(item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        title={collapsed ? item.label : undefined}
        className={cn(
          "flex items-center gap-3 rounded-md pl-[9px] pr-3 py-2 text-sm transition-colors border-l-[3px]",
          active
            ? "border-primary bg-primary/10 text-primary font-medium"
            : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {!collapsed && <span>{item.label}</span>}
      </Link>
    );
  };

  const settingsVisible = canSee(settingsItem);

  return (
    <aside
      className={cn(
        "relative flex h-full flex-col border-r border-border bg-card transition-all duration-300",
        collapsed ? "w-16" : "w-64"
      )}
    >
      {/* Org identity */}
      <div className="flex h-16 items-center border-b border-border px-4 gap-3 overflow-hidden">
        {orgLogoUrl ? (
          <img
            src={orgLogoUrl}
            alt={orgName ?? "Лого"}
            className="h-8 w-8 shrink-0 rounded object-contain"
          />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground text-sm font-bold">
            {orgName ? orgName.charAt(0).toUpperCase() : "T"}
          </div>
        )}
        {!collapsed && (
          <span className="truncate text-sm font-semibold tracking-tight text-foreground">
            {orgName ?? "TaskFlow"}
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto p-2 space-y-4">
        {navGroups.map((group, gi) => {
          const visibleItems = group.items.filter(canSee);
          if (visibleItems.length === 0) return null;
          return (
            <div key={gi}>
              {group.label && !collapsed && (
                <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 select-none">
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
      {settingsVisible && (
        <div className="border-t border-border p-2">
          {renderItem(settingsItem)}
        </div>
      )}

      {/* Collapse toggle */}
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="absolute -right-3 top-20 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm hover:text-foreground"
        aria-label={collapsed ? "Дэлгэх" : "Хураах"}
      >
        {collapsed ? (
          <ChevronRight className="h-3 w-3" />
        ) : (
          <ChevronLeft className="h-3 w-3" />
        )}
      </button>
    </aside>
  );
}
