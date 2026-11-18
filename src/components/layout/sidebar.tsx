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
  UserRound,
  CircleUser,
  ClipboardList,
  CheckSquare,
  ListTodo,
  ClipboardCheck,
  BarChart3,
  CalendarDays,
  CalendarCheck,
  CalendarRange,
  BarChart2,
  ShieldAlert,
  PartyPopper,
  Baby,
  Megaphone,
  Activity,
  Presentation,
  Clock,
  Target,
  TrendingUp,
  ScrollText,
  MessageSquare,
  Mail,
  FolderOpen,
  Wrench,
  Rss,
  BookOpen,
  GraduationCap,
  Settings2,
  Sparkles,
  Puzzle,
  SpellCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/components/providers/permissions-provider";

type NavItem = {
  href: string;
  label: string;
  icon: React.ElementType;
  permission?: string;
  anyPermission?: string[];
};

type NavGroup = {
  label?: string;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    items: [
      { href: "/dashboard",       label: "Хяналтын самбар",       icon: LayoutDashboard },
      { href: "/feed",            label: "Мэдээллийн урсгал",     icon: Rss },
      { href: "/announcements",   label: "Зарлал",                icon: Megaphone },
      { href: "/chat",            label: "Дотоод чат",            icon: MessageSquare },
      { href: "/letters",         label: "Албан захидал",         icon: Mail },
      { href: "/requests",        label: "Үйлчилгээний хүсэлт",  icon: Wrench },
    ],
  },
  {
    label: "УДИРДЛАГА",
    items: [
      { href: "/briefings/report",  label: "Танилцсан тайлан", icon: Activity,  anyPermission: ["briefing:report", "safety:manage", "briefing:report:unit"] },
      { href: "/organizations", label: "Байгууллагууд",   icon: Building2,  permission: "organizations:list" },
      { href: "/units",         label: "Нэгжийн бүтэц",  icon: LayoutGrid, permission: "units:list" },
      { href: "/positions",     label: "Албан тушаалууд", icon: Briefcase,  permission: "positions:list" },
      { href: "/users",         label: "Хэрэглэгчид",    icon: Users,      permission: "users:list" },
      { href: "/roles",         label: "Дүрүүд",         icon: Shield,     permission: "roles:list" },
      { href: "/audit-logs",    label: "Үйлдлийн лог",   icon: ScrollText, permission: "audit:read" },
    ],
  },
  {
    label: "ХҮНИЙ НӨӨЦ",
    items: [
      { href: "/hr/dashboard",       label: "HR Дашбоард",          icon: BarChart3,      anyPermission: ["hr:read", "hr:read:unit"] },
      { href: "/hr",                 label: "Ажилчид",              icon: UserRound,      anyPermission: ["hr:read", "hr:read:unit"] },
      { href: "/hr/children",        label: "Хүүхдийн бүртгэл",    icon: Baby,           anyPermission: ["children:read", "children:read:unit"] },
      { href: "/hr/change-requests", label: "Өөрчлөлтийн хүсэлт",  icon: ClipboardList,  permission: "hr:write" },
      { href: "/leave",             label: "Ээлжийн амралт",       icon: CalendarDays },
      { href: "/leave/requests",    label: "Амралтын хүсэлт",      icon: CalendarCheck,  permission: "hr:write" },
      { href: "/leave/calendar",    label: "Амралтын календарь",   icon: CalendarRange,  anyPermission: ["leave:read", "leave:read:unit"] },
      { href: "/leave/balances",    label: "Үлдэгдэл хяналт",      icon: BarChart2,      anyPermission: ["leave:read", "leave:read:unit"] },
      { href: "/leave/rules",       label: "Амралтын дүрэм",       icon: ShieldAlert,    anyPermission: ["leave:manage", "leave:manage:unit"] },
      { href: "/leave/holidays",    label: "Баярын өдрүүд",        icon: PartyPopper,    permission: "hr:write" },
      { href: "/my-schedule",        label: "Миний хуваарь",         icon: CalendarDays },
      { href: "/my-profile",        label: "Миний профайл",         icon: CircleUser },
    ],
  },
  {
    label: "ФАЙЛЫН САН",
    items: [
      { href: "/files", label: "Файлын сан", icon: FolderOpen },
    ],
  },
  {
    label: "ДААЛГАВАР",
    items: [
      { href: "/tasks/my",       label: "Миний даалгавар",   icon: CheckSquare },
      { href: "/tasks/assigned", label: "Өгсөн даалгавар",  icon: ListTodo,       permission: "tasks:assign" },
      { href: "/tasks/unit",     label: "Нэгжийн даалгавар", icon: ClipboardCheck, permission: "tasks:assign" },
    ],
  },
  {
    label: "ХУРАЛ",
    items: [
      { href: "/meetings",           label: "Хурлын үүрэг",  icon: Presentation },
      { href: "/meetings/dashboard", label: "Хурлын тайлан", icon: BarChart3, anyPermission: ["meeting:manage", "meeting:evaluate"] },
    ],
  },
  {
    label: "ҮНЭЛГЭЭ",
    items: [
      { href: "/evaluations",           label: "Гүйцэтгэлийн үнэлгээ", icon: TrendingUp, anyPermission: ["evaluation:manage", "evaluation:manage:unit"] },
      { href: "/evaluations/dashboard", label: "Үнэлгээний тайлан",     icon: BarChart3,  anyPermission: ["evaluation:manage", "evaluation:manage:unit"] },
      { href: "/evaluations/360",       label: "360° санал",            icon: Sparkles,   anyPermission: ["review:manage", "review:manage:unit"] },
      { href: "/evaluations/360/my",    label: "Миний үнэлэх санал",     icon: Sparkles },
      { href: "/my-evaluations",        label: "Миний үнэлгээ",          icon: BarChart2 },
    ],
  },
  {
    label: "ТЕСТ/ШАЛГАЛТ",
    items: [
      { href: "/quiz",        label: "Миний тест",    icon: GraduationCap },
      { href: "/quiz/manage", label: "Тест удирдах",  icon: Settings2,  permission: "quiz:manage" },
      { href: "/quiz/bank",   label: "Асуултын сан",  icon: BookOpen,   permission: "quiz:manage" },
    ],
  },
  {
    label: "ҮГИЙН СҮЛЖЭЭ",
    items: [
      { href: "/crossword/bank",   label: "Асуултын сан", icon: Puzzle,     permission: "crossword:manage" },
      { href: "/crossword/manage", label: "Үгийн сүлжээ үүсгэх", icon: LayoutGrid, permission: "crossword:manage" },
      { href: "/crossword/report", label: "Тайлан",       icon: BarChart3,  permission: "crossword:manage" },
    ],
  },
  {
    label: "ҮГ ОЛДОГ",
    items: [
      { href: "/wordsearch/bank", label: "Үгийн сан", icon: SpellCheck, permission: "wordsearch:manage" },
      { href: "/wordsearch/manage", label: "Үг олдог үүсгэх", icon: LayoutGrid, permission: "wordsearch:manage" },
      { href: "/wordsearch/report", label: "Тайлан", icon: BarChart3, permission: "wordsearch:manage" },
    ],
  },
  {
    label: "СУДАЛГАА",
    items: [
      { href: "/surveys",        label: "Миний судалгаа",   icon: ClipboardCheck },
      { href: "/surveys/manage", label: "Судалгаа удирдах", icon: ClipboardList, permission: "survey:manage" },
    ],
  },
  {
    label: "KPI",
    items: [
      { href: "/kpi",        label: "Миний KPI",    icon: Target },
      { href: "/kpi/report", label: "KPI тайлан",   icon: BarChart3, anyPermission: ["kpi:read", "kpi:read:unit", "kpi:manage"] },
      { href: "/kpi/manage", label: "KPI тохиргоо", icon: Wrench,    permission: "kpi:manage" },
    ],
  },
  {
    label: "OKR",
    items: [
      { href: "/okr",        label: "Зорилгын мод", icon: Target },
      { href: "/okr/my",     label: "Миний OKR",    icon: UserRound },
      { href: "/okr/report", label: "OKR тайлан",   icon: BarChart3, anyPermission: ["okr:read", "okr:read:unit", "okr:manage", "okr:manage:unit"] },
      { href: "/okr/manage", label: "OKR тохиргоо", icon: Settings2, permission: "okr:manage" },
    ],
  },
  {
    label: "ЦАГИЙН ХУВААРЬ",
    items: [
      { href: "/work-schedule",          label: "Цагийн төрлүүд",         icon: Clock,        permission: "schedule:manage" },
      { href: "/work-schedule/positions", label: "Албан тушаалын тохиргоо", icon: Clock,       permission: "schedule:manage" },
      { href: "/work-schedule/monthly",  label: "Сарын хуваарь",          icon: CalendarDays, anyPermission: ["schedule:manage", "schedule:manage:unit"] },
      { href: "/work-schedule/report",   label: "Цагийн тайлан",           icon: BarChart3,    anyPermission: ["schedule:manage", "schedule:manage:unit"] },
    ],
  },
];

const settingsItem: NavItem = {
  href: "/settings",
  label: "Тохиргоо",
  icon: Settings,
};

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
  const perms = usePermissions();

  const canSee = ({ permission, anyPermission }: NavItem) => {
    if (perms.includes("*")) return true;
    if (anyPermission) return anyPermission.some((p) => perms.includes(p));
    if (permission) return perms.includes(permission);
    return true;
  };

  const renderItem = (item: NavItem) => {
    const active =
      pathname.startsWith(item.href) &&
      (item.href !== "/hr" ||
        pathname === "/hr" ||
        (!pathname.startsWith("/hr/change-requests") && !pathname.startsWith("/hr/dashboard") && !pathname.startsWith("/hr/children"))) &&
      (item.href !== "/tasks/my" || !pathname.startsWith("/tasks/assigned")) &&
      (item.href !== "/leave" || pathname === "/leave" || (!pathname.startsWith("/leave/requests") && !pathname.startsWith("/leave/calendar") && !pathname.startsWith("/leave/balances") && !pathname.startsWith("/leave/holidays") && !pathname.startsWith("/leave/rules"))) &&
      (item.href !== "/meetings" || !pathname.startsWith("/meetings/dashboard")) &&
      (item.href !== "/evaluations" || (!pathname.startsWith("/evaluations/dashboard") && !pathname.startsWith("/evaluations/360"))) &&
      (item.href !== "/evaluations/360" || !pathname.startsWith("/evaluations/360/my")) &&
      (item.href !== "/work-schedule" || pathname === "/work-schedule" || (!pathname.startsWith("/work-schedule/positions") && !pathname.startsWith("/work-schedule/monthly") && !pathname.startsWith("/work-schedule/report"))) &&
      (item.href !== "/quiz" || pathname === "/quiz" || pathname.startsWith("/quiz/") && !pathname.startsWith("/quiz/bank") && !pathname.startsWith("/quiz/manage")) &&
      (item.href !== "/kpi" || pathname === "/kpi" || (!pathname.startsWith("/kpi/manage") && !pathname.startsWith("/kpi/report"))) &&
      (item.href !== "/okr" || pathname === "/okr" || (!pathname.startsWith("/okr/my") && !pathname.startsWith("/okr/manage") && !pathname.startsWith("/okr/report")));
    const Icon = item.icon;
    const badge =
      (item.href === "/hr/change-requests" && hrPendingCount > 0)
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
        title={collapsed ? item.label : undefined}
        onClick={onNavigate}
        className={cn(
          "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-all duration-150",
          active
            ? "bg-primary/10 text-primary font-semibold"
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
                <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/50 select-none">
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
