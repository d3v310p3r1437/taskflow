/**
 * Module registry (RM-23) — the single source of truth for which routes, permissions,
 * server action files and API routes belong to a toggleable module.
 *
 * Pure module (no DB / server imports): usable from client components, server code and tests.
 * Anything not listed here is a "core" part of the system and is always enabled.
 */

export const MODULE_KEYS = [
  "feed", "announcements", "chat", "letters", "requests", "files",
  "leave", "work-schedule", "briefings",
  "tasks", "plans", "meetings", "evaluations", "review360", "kpi", "okr", "org-values",
  "quiz", "crossword", "wordsearch", "surveys",
  "badges",
  "attendance",
  "trips",
  "policies",
  "petitions",
  "safety",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export type ModuleGroup = "communication" | "hr" | "performance" | "learning" | "rewards";

export type ModuleDef = {
  key: ModuleKey;
  label: string;
  group: ModuleGroup;
  /** Route prefixes (match the path itself or any sub-path). */
  routes: string[];
  /** Permission key prefixes (e.g. "quiz:" also matches "quiz:report:unit"). */
  permissionPrefixes: string[];
  /** File names (no extension) under src/server/actions/. */
  actionFiles: string[];
  /** Route directories under src/app/api/ (without /route.ts). */
  apiRoutes: string[];
  /** Modules this one works better with; only a warning, never blocks. */
  softRequires?: ModuleKey[];
};

export const MODULES: readonly ModuleDef[] = [
  { key: "feed", label: "Мэдээллийн урсгал", group: "communication", routes: ["/feed"], permissionPrefixes: ["feed:"], actionFiles: ["feed", "feed-poll", "feed-upload"], apiRoutes: [] },
  { key: "announcements", label: "Зарлал", group: "communication", routes: ["/announcements"], permissionPrefixes: ["announcement:"], actionFiles: ["announcements", "announcement-file-upload"], apiRoutes: [] },
  { key: "chat", label: "Дотоод чат", group: "communication", routes: ["/chat"], permissionPrefixes: [], actionFiles: ["chat", "chat-group", "chat-upload"], apiRoutes: ["chat/stream"] },
  { key: "letters", label: "Албан захидал", group: "communication", routes: ["/letters"], permissionPrefixes: [], actionFiles: ["letters", "letter-image-upload"], apiRoutes: [] },
  { key: "requests", label: "Үйлчилгээний хүсэлт", group: "communication", routes: ["/requests"], permissionPrefixes: ["request:"], actionFiles: ["service-requests", "service-request-file-upload"], apiRoutes: ["requests/attachments/[attachmentId]"] },
  { key: "files", label: "Файлын сан", group: "communication", routes: ["/files"], permissionPrefixes: ["files:"], actionFiles: ["file-repository"], apiRoutes: ["files/[fileId]/download"] },
  { key: "leave", label: "Ээлжийн амралт", group: "hr", routes: ["/leave"], permissionPrefixes: ["leave:"], actionFiles: ["annual-leave", "leave-rules", "leave-overlap"], apiRoutes: [] },
  { key: "work-schedule", label: "Цагийн хуваарь", group: "hr", routes: ["/work-schedule", "/my-schedule"], permissionPrefixes: ["schedule:"], actionFiles: ["work-schedule", "monthly-schedule", "schedule-report"], apiRoutes: [] },
  { key: "briefings", label: "Өдрийн мэдээ, ХАБЭА", group: "hr", routes: ["/briefings", "/settings/safety"], permissionPrefixes: ["briefing:", "safety:"], actionFiles: ["daily-briefing", "briefing-image-upload"], apiRoutes: [] },
  { key: "tasks", label: "Даалгавар", group: "performance", routes: ["/tasks"], permissionPrefixes: ["tasks:"], actionFiles: ["tasks"], apiRoutes: [] },
  { key: "plans", label: "Төлөвлөгөө", group: "performance", routes: ["/plans"], permissionPrefixes: ["plan:"], actionFiles: ["plans"], apiRoutes: [] },
  { key: "meetings", label: "Хурлын үүрэг", group: "performance", routes: ["/meetings"], permissionPrefixes: ["meeting:", "meetings:"], actionFiles: ["meetings"], apiRoutes: [] },
  { key: "evaluations", label: "Гүйцэтгэлийн үнэлгээ", group: "performance", routes: ["/evaluations", "/my-evaluations", "/settings/evaluation"], permissionPrefixes: ["evaluation:", "evaluation-config:"], actionFiles: ["performance-evaluations", "evaluation-config"], apiRoutes: [], softRequires: ["plans", "meetings"] },
  { key: "review360", label: "360° санал", group: "performance", routes: ["/evaluations/360", "/settings/competencies"], permissionPrefixes: ["review:"], actionFiles: ["review-competencies", "review-cycles", "review-report", "review-take"], apiRoutes: [] },
  { key: "kpi", label: "KPI", group: "performance", routes: ["/kpi"], permissionPrefixes: ["kpi:"], actionFiles: ["kpi"], apiRoutes: [], softRequires: ["tasks", "leave", "work-schedule"] },
  { key: "okr", label: "OKR", group: "performance", routes: ["/okr"], permissionPrefixes: ["okr:"], actionFiles: ["okr"], apiRoutes: [] },
  { key: "org-values", label: "Үнэт зүйл, алсын хараа", group: "performance", routes: ["/settings/values", "/settings/vision"], permissionPrefixes: ["values:", "vision:"], actionFiles: ["org-values"], apiRoutes: [] },
  { key: "quiz", label: "Тест", group: "learning", routes: ["/quiz"], permissionPrefixes: ["quiz:", "compliance:"], actionFiles: ["quiz", "quiz-import", "quiz-live", "quiz-practice", "quiz-questions", "quiz-report", "quiz-take", "quiz-take-server", "quiz-upload"], apiRoutes: ["quiz/import-template", "quiz/live/[sessionId]/stream", "quiz/[attemptId]/certificate"] },
  { key: "crossword", label: "Үгийн сүлжээ", group: "learning", routes: ["/crossword"], permissionPrefixes: ["crossword:"], actionFiles: ["crossword", "crossword-import", "crossword-play", "crossword-questions", "crossword-report"], apiRoutes: ["crossword/import-template"] },
  { key: "wordsearch", label: "Үг олдог", group: "learning", routes: ["/wordsearch"], permissionPrefixes: ["wordsearch:"], actionFiles: ["wordsearch", "wordsearch-collect", "wordsearch-import", "wordsearch-play", "wordsearch-report", "wordsearch-words"], apiRoutes: ["wordsearch/import-template", "wordsearch/signals", "wordsearch/[id]/stream"] },
  { key: "surveys", label: "Судалгаа", group: "learning", routes: ["/surveys"], permissionPrefixes: ["survey:"], actionFiles: ["survey", "survey-report", "survey-take"], apiRoutes: [] },
  { key: "attendance", label: "Ирц", group: "hr", routes: ["/attendance"], permissionPrefixes: ["attendance:"], actionFiles: ["attendance", "attendance-admin", "attendance-import", "attendance-corrections"], apiRoutes: ["attendance/export"], softRequires: ["work-schedule", "leave"] },
  { key: "trips", label: "Албан томилолт", group: "hr", routes: ["/trips"], permissionPrefixes: ["trip:"], actionFiles: ["trips"], apiRoutes: ["trips/attachments/[attachmentId]"], softRequires: ["attendance"] },
  { key: "policies", label: "Дүрэм, журам", group: "communication", routes: ["/policies"], permissionPrefixes: ["policy:"], actionFiles: ["policies"], apiRoutes: ["policies/versions/[versionId]/file", "policies/export"] },
  { key: "petitions", label: "Өргөдөл, гомдол", group: "communication", routes: ["/petitions"], permissionPrefixes: ["petition:"], actionFiles: ["petitions"], apiRoutes: ["petitions/attachments/[attachmentId]", "petitions/export"] },
  { key: "safety", label: "ХАБЭА: зөрчил, осол, үзлэг", group: "hr", routes: ["/safety"], permissionPrefixes: ["hse:"], actionFiles: ["safety", "safety-inspections"], apiRoutes: ["safety/photos/[photoId]", "safety/export"] },
  { key: "badges", label: "Цол", group: "rewards", routes: ["/settings/badges"], permissionPrefixes: ["badge:"], actionFiles: ["badges", "my-badges"], apiRoutes: [] },
];

export const MODULE_BY_KEY: Map<ModuleKey, ModuleDef> = new Map(MODULES.map((m) => [m.key, m]));

/** Paths shared by several modules: open when ANY owner module is enabled. Checked first. */
const SHARED_ROUTES: { route: string; modules: ModuleKey[] }[] = [
  { route: "/quiz/report", modules: ["quiz", "crossword", "wordsearch"] },
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

const ROUTE_TABLE: { route: string; key: ModuleKey }[] = MODULES.flatMap((m) =>
  m.routes.map((route) => ({ route, key: m.key })),
).sort((a, b) => b.route.length - a.route.length);

/** Modules owning the path (any of them enabled opens it); `null` = core path. */
export function modulesForPath(pathname: string): ModuleKey[] | null {
  for (const s of SHARED_ROUTES) {
    if (matchesPrefix(pathname, s.route)) return [...s.modules];
  }
  for (const r of ROUTE_TABLE) {
    if (matchesPrefix(pathname, r.route)) return [r.key];
  }
  return null;
}

const PERMISSION_TABLE: { prefix: string; key: ModuleKey }[] = MODULES.flatMap((m) =>
  m.permissionPrefixes.map((prefix) => ({ prefix, key: m.key })),
).sort((a, b) => b.prefix.length - a.prefix.length);

export function moduleForPermission(key: string): ModuleKey | null {
  for (const p of PERMISSION_TABLE) {
    if (key.startsWith(p.prefix)) return p.key;
  }
  return null;
}

/** Drops permissions that belong to disabled modules. "*" is kept as is. */
export function effectivePermissions(perms: string[], enabled: ReadonlySet<ModuleKey>): string[] {
  return perms.filter((p) => {
    if (p === "*") return true;
    const m = moduleForPermission(p);
    return m === null || enabled.has(m);
  });
}

export function isPathEnabled(pathname: string, enabled: ReadonlySet<ModuleKey>): boolean {
  const mods = modulesForPath(pathname);
  if (mods === null) return true;
  return mods.some((m) => enabled.has(m));
}

export function softRequirementWarnings(
  enabled: ReadonlySet<ModuleKey>,
): { module: ModuleKey; missing: ModuleKey[] }[] {
  const out: { module: ModuleKey; missing: ModuleKey[] }[] = [];
  for (const m of MODULES) {
    if (!enabled.has(m.key) || !m.softRequires) continue;
    const missing = m.softRequires.filter((r) => !enabled.has(r));
    if (missing.length > 0) out.push({ module: m.key, missing });
  }
  return out;
}
