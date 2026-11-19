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
      { href: "/evaluations/360/my",    label: "Миний 360°",             icon: Sparkles },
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

export const settingsItem: NavItem = {
  href: "/settings",
  label: "Тохиргоо",
  icon: Settings,
};

/** Every nav item, flattened (settings included). */
export const allNavItems: NavItem[] = [...navGroups.flatMap((g) => g.items), settingsItem];
