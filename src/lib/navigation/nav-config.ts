/**
 * Sidebar navigation — single source for the sidebar, active-item matching and breadcrumbs (PHASE6 6.0).
 * Each item declares the permission(s) its page needs (UI hides; the server still enforces).
 */
import {
  LayoutDashboard,
  Users,
  Building2,
  LayoutGrid,
  Settings,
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
  Plane,
  BookCheck,
  Inbox,
  HardHat,
  ListChecks,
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

export type NavItem = {
  href: string;
  label: string;
  icon: React.ElementType;
  permission?: string;
  anyPermission?: string[];
};

export type NavGroup = {
  label?: string;
  items: NavItem[];
};

export const navGroups: NavGroup[] = [
  {
    items: [
      { href: "/dashboard",       label: "Хяналтын самбар",       icon: LayoutDashboard },
      { href: "/feed",            label: "Мэдээллийн урсгал",     icon: Rss },
      { href: "/announcements",   label: "Зарлал",                icon: Megaphone },
      { href: "/chat",            label: "Дотоод чат",            icon: MessageSquare },
      { href: "/letters",         label: "Албан захидал",         icon: Mail },
      { href: "/requests",        label: "Үйлчилгээний хүсэлт",  icon: Wrench },
      { href: "/petitions",       label: "Өргөдөл, гомдол",       icon: Inbox },
      { href: "/policies",        label: "Дүрэм, журам",          icon: BookCheck },
      { href: "/safety",          label: "Зөрчил, осол",          icon: HardHat },
      { href: "/safety/inspections", label: "ХАБЭА-н үзлэг",     icon: ListChecks, anyPermission: ["hse:inspect", "hse:manage", "hse:manage:unit"] },
    ],
  },
  {
    label: "УДИРДЛАГА",
    items: [
      { href: "/briefings/report",  label: "Танилцсан тайлан", icon: Activity,  anyPermission: ["briefing:report", "safety:manage", "briefing:report:unit"] },
      { href: "/organizations", label: "Байгууллагууд",   icon: Building2,  permission: "organizations:list" },
      { href: "/units",         label: "Байгууллагын бүтэц", icon: LayoutGrid, anyPermission: ["units:list", "unit-types:list", "positions:list"] },
      { href: "/users",         label: "Хэрэглэгчид",    icon: Users,      permission: "users:list" },
      { href: "/roles",         label: "Дүрүүд",         icon: Shield,     permission: "roles:list" },
      { href: "/audit-logs",    label: "Үйлдлийн лог",   icon: ScrollText, permission: "audit:read" },
    ],
  },
  {
    label: "ХҮНИЙ НӨӨЦ",
    items: [
      { href: "/hr",                 label: "Хүний нөөц",           icon: UserRound,      anyPermission: ["hr:read", "hr:read:unit", "children:read", "children:read:unit", "hr:write"] },
      { href: "/leave",             label: "Ээлжийн амралт",       icon: CalendarDays },
      { href: "/attendance",        label: "Ирц",                  icon: Clock },
      { href: "/trips",             label: "Албан томилолт",       icon: Plane },
      { href: "/work-schedule",     label: "Цагийн хуваарь",       icon: Clock,          anyPermission: ["schedule:manage", "schedule:manage:unit"] },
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
      { href: "/tasks",          label: "Даалгавар",          icon: CheckSquare },
    ],
  },
  {
    label: "ТӨЛӨВЛӨГӨӨ",
    items: [
      { href: "/plans",             label: "Төлөвлөгөө",    icon: ClipboardList },
    ],
  },
  {
    label: "ХУРАЛ",
    items: [
      { href: "/meetings",           label: "Хурлын үүрэг",  icon: Presentation },
    ],
  },
  {
    label: "ҮНЭЛГЭЭ",
    items: [
      { href: "/evaluations",           label: "Гүйцэтгэлийн үнэлгээ", icon: TrendingUp, anyPermission: ["evaluation:manage", "evaluation:manage:unit"] },
      { href: "/evaluations/dashboard", label: "Үнэлгээний тайлан",     icon: BarChart3,  anyPermission: ["evaluation:manage", "evaluation:manage:unit"] },
      { href: "/evaluations/360",       label: "360° санал",            icon: Sparkles,   anyPermission: ["review:manage", "review:manage:unit"] },
      { href: "/evaluations/360/my",    label: "Миний 360°",             icon: Sparkles },
      { href: "/my-evaluations",        label: "Миний үнэлгээ",          icon: BarChart2 },
    ],
  },
  {
    // PC-04: тест, үгийн сүлжээ, үг олдог — нэг бүлэг; тайлан нэг (PC-01)
    label: "ТЕСТ, ТОГЛООМ",
    items: [
      { href: "/quiz",              label: "Миний тест",          icon: GraduationCap },
      { href: "/quiz/manage",       label: "Тест удирдах",        icon: Settings2,  permission: "quiz:manage" },
      { href: "/quiz/bank",         label: "Тестийн асуултын сан", icon: BookOpen,   permission: "quiz:manage" },
      { href: "/crossword/manage",  label: "Үгийн сүлжээ",        icon: Puzzle,     permission: "crossword:manage" },
      { href: "/crossword/bank",    label: "Үгийн сүлжээний сан", icon: BookOpen,   permission: "crossword:manage" },
      { href: "/wordsearch/manage", label: "Үг олдог",            icon: SpellCheck, permission: "wordsearch:manage" },
      { href: "/wordsearch/bank",   label: "Үг олдогийн сан",     icon: BookOpen,   permission: "wordsearch:manage" },
      { href: "/quiz/report",       label: "Тест, тоглоомын тайлан", icon: BarChart3, anyPermission: ["quiz:report", "quiz:report:unit", "crossword:manage", "wordsearch:manage"] },
    ],
  },
  {
    label: "СУДАЛГАА",
    items: [
      { href: "/surveys",        label: "Судалгаа",          icon: ClipboardCheck },
    ],
  },
  {
    label: "KPI",
    items: [
      { href: "/kpi",        label: "KPI",          icon: Target },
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
];

export const settingsItem: NavItem = {
  href: "/settings",
  label: "Тохиргоо",
  icon: Settings,
};

/** Every nav item, flattened (settings included). */
export const allNavItems: NavItem[] = [...navGroups.flatMap((g) => g.items), settingsItem];
