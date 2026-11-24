/**
 * Permanent redirects for pages merged in PHASE6 (old URLs live on in notification links stored in the DB,
 * bookmarks and muscle memory — never remove an entry). Consumed by next.config.ts `redirects()`.
 * tests/unit/nav-redirects.test.ts checks every destination is a real page and no source still has one.
 */
export interface NavRedirect {
  source: string;
  destination: string;
}

export const NAV_REDIRECTS: NavRedirect[] = [
  // PC-01: тоглоомын тайлан → тест, тоглоомын нэгдсэн тайлан
  { source: "/crossword/report", destination: "/quiz/report?tab=crossword" },
  { source: "/wordsearch/report", destination: "/quiz/report?tab=wordsearch" },
  // PC-08: KPI тайлан, тохиргоо → /kpi tab
  { source: "/kpi/report", destination: "/kpi?tab=report" },
  { source: "/kpi/manage", destination: "/kpi?tab=manage" },
  // PC-13/14: хурлын тайлан → tab, шинэ хурал → dialog
  { source: "/meetings/dashboard", destination: "/meetings?tab=report" },
  { source: "/meetings/new", destination: "/meetings?new=1" },
  // PC-23: зарлал удирдах → tab
  { source: "/announcements/manage", destination: "/announcements?tab=manage" },
  // PC-24, PC-26
  { source: "/surveys/manage", destination: "/surveys?tab=manage" },
  { source: "/requests/report", destination: "/requests?tab=report" },
  // PC-11: даалгаврын 3 жагсаалт → /tasks tab
  { source: "/tasks/my", destination: "/tasks?tab=my" },
  { source: "/tasks/assigned", destination: "/tasks?tab=assigned" },
  { source: "/tasks/unit", destination: "/tasks?tab=unit" },
  // PC-15/16: амралтын хуудсууд → /leave tab
  { source: "/leave/requests", destination: "/leave?tab=requests" },
  { source: "/leave/calendar", destination: "/leave?tab=calendar" },
  { source: "/leave/balances", destination: "/leave?tab=balances" },
  { source: "/leave/rules", destination: "/leave?tab=settings" },
  { source: "/leave/holidays", destination: "/leave?tab=settings" },
  // PC-17: цагийн хуваарь → /work-schedule tab
  { source: "/work-schedule/monthly", destination: "/work-schedule?tab=monthly" },
  { source: "/work-schedule/report", destination: "/work-schedule?tab=report" },
  { source: "/work-schedule/positions", destination: "/work-schedule?tab=positions" },
  // PC-18: HR дашбоард, хүүхэд, хүсэлт → /hr tab
  { source: "/hr/dashboard", destination: "/hr?tab=dashboard" },
  { source: "/hr/children", destination: "/hr?tab=children" },
  { source: "/hr/change-requests", destination: "/hr?tab=requests" },
  // PC-22: байгууллагын бүтэц hub
  { source: "/units/types", destination: "/units?tab=types" },
  { source: "/positions", destination: "/units?tab=positions" },
  // PC-05: тохиргооны хуудсууд /settings дор
  { source: "/vision", destination: "/settings/vision" },
  { source: "/safety-briefings", destination: "/settings/safety" },
];
