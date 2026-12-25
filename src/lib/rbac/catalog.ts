/**
 * Permission catalog — the single source of truth (RBAC_PROPOSAL Б, phase 4.1).
 *
 * Every permission key, its module, Mongolian label/description, scope, and the default roles are
 * defined here. `scripts/seed.ts`, `scripts/backfill-permissions.ts` and `createDefaultRolesForOrg`
 * (`src/lib/default-roles.ts`) sync the database from this file idempotently — adding a key here is
 * the whole change; no hand-maintained copies.
 *
 * Pure module (no DB imports): usable from scripts, server code and client UI.
 */

export type PermissionScope = "platform" | "org" | "self";

export type PermissionDef = {
  key: string;
  module: string;
  label: string;
  description: string;
  /** platform = acts across organizations (super-admin only); self = own data only. */
  scope: PermissionScope;
  /** Keys this one presupposes (UI hint for the role editor — phase 6; NOT used by checks). */
  implies?: readonly string[];
  /** Grants control over people, rights or sensitive data — flagged in the role editor. */
  dangerous?: boolean;
};

export const PERMISSION_MODULES: Record<string, string> = {
  organizations: "Байгууллага",
  units: "Бүтэц, нэгж",
  users: "Хэрэглэгч",
  positions: "Албан тушаал",
  roles: "Дүр, эрх",
  hr: "Хүний нөөц",
  leave: "Ээлжийн амралт",
  schedule: "Цагийн хуваарь",
  attendance: "Ирц",
  trips: "Албан томилолт",
  policies: "Дүрэм, журам",
  petitions: "Өргөдөл, гомдол",
  safety: "Зөрчил, осол",
  tasks: "Даалгавар",
  meetings: "Хурлын үүрэг",
  evaluation: "Гүйцэтгэлийн үнэлгээ",
  kpi: "KPI",
  plans: "Төлөвлөгөө",
  okr: "OKR",
  review: "360° санал",
  communication: "Харилцаа, мэдээлэл",
  briefing: "Өдрийн мэдээ, ХАБЭА",
  files: "Файлын сан",
  learning: "Тест, тоглоом, судалгаа",
  badges: "Цол",
  requests: "Хүсэлт",
  system: "Систем",
};

const P = (
  key: string,
  module: keyof typeof PERMISSION_MODULES,
  description: string,
  extra: Partial<Pick<PermissionDef, "scope" | "implies" | "dangerous" | "label">> = {},
): PermissionDef => ({
  key,
  module,
  label: extra.label ?? description,
  description,
  scope: extra.scope ?? "org",
  ...(extra.implies ? { implies: extra.implies } : {}),
  ...(extra.dangerous ? { dangerous: true } : {}),
});

export const PERMISSIONS: readonly PermissionDef[] = [
  // Байгууллага
  P("organizations:list", "organizations", "Байгууллагуудын жагсаалт харах"),
  P("organizations:create", "organizations", "Байгууллага нэмэх", { scope: "platform", dangerous: true }),
  P("organizations:update", "organizations", "Байгууллага засах", { implies: ["organizations:list"] }),
  P("organizations:toggle", "organizations", "Байгууллагын төлөв өөрчлөх", { scope: "platform", dangerous: true }),
  P("organizations:modules", "organizations", "Байгууллагын модулийг асаах/унтраах", { scope: "platform", dangerous: true }),
  P("vision:manage", "organizations", "Алсын хараа, эрхэм зорилгыг тохируулах"),
  // Бүтэц
  P("units:list", "units", "Нэгжийн бүтэц харах"),
  P("units:create", "units", "Нэгж нэмэх", { implies: ["units:list"] }),
  P("units:update", "units", "Нэгж засах", { implies: ["units:list"] }),
  P("units:toggle", "units", "Нэгжийн төлөв өөрчлөх", { implies: ["units:list"] }),
  P("units:delete", "units", "Нэгж устгах", { implies: ["units:list"] }),
  P("unit-types:list", "units", "Нэгжийн төрлийн жагсаалт"),
  P("unit-types:create", "units", "Нэгжийн төрөл нэмэх", { implies: ["unit-types:list"] }),
  P("unit-types:update", "units", "Нэгжийн төрөл засах", { implies: ["unit-types:list"] }),
  P("unit-types:delete", "units", "Нэгжийн төрөл устгах", { implies: ["unit-types:list"] }),
  // Хэрэглэгч
  P("users:list", "users", "Хэрэглэгчдийн жагсаалт"),
  P("users:create", "users", "Хэрэглэгч нэмэх", { implies: ["users:list"], dangerous: true }),
  P("users:update", "users", "Хэрэглэгч засах", { implies: ["users:list"], dangerous: true }),
  P("users:toggle", "users", "Хэрэглэгчийн төлөв өөрчлөх", { implies: ["users:list"], dangerous: true }),
  // Албан тушаал
  P("positions:list", "positions", "Албан тушаалын жагсаалт"),
  P("positions:create", "positions", "Албан тушаал нэмэх", { implies: ["positions:list"] }),
  P("positions:update", "positions", "Албан тушаал засах", { implies: ["positions:list"] }),
  P("positions:delete", "positions", "Албан тушаал устгах", { implies: ["positions:list"] }),
  // Дүр
  P("roles:list", "roles", "Дүрүүдийн жагсаалт"),
  P("roles:create", "roles", "Дүр нэмэх", { implies: ["roles:list"], dangerous: true }),
  P("roles:update", "roles", "Дүр засах", { implies: ["roles:list"], dangerous: true }),
  P("roles:delete", "roles", "Дүр устгах", { implies: ["roles:list"], dangerous: true }),
  // Хүний нөөц
  P("hr:read", "hr", "Ажилчдын жагсаалт, дэлгэрэнгүй харах"),
  P("hr:read:unit", "hr", "HR дашбоард + ажилчдын жагсаалт — зөвхөн өөрийн нэгж scope"),
  P("hr:write", "hr", "Ажилтан нэмэх, засах, архивлах", { implies: ["hr:read"], dangerous: true }),
  P("hr:read-sensitive", "hr", "Хууль зүйн мэдээлэл харах, засах (эмзэг)", { implies: ["hr:read"], dangerous: true }),
  P("children:read", "hr", "Хүүхдийн бүртгэл — бүх байгууллага"),
  P("children:read:unit", "hr", "Хүүхдийн бүртгэл — зөвхөн өөрийн нэгж scope"),
  P("employee:read-own", "hr", "Өөрийн ажилтаны бүртгэл харах", { scope: "self" }),
  // Амралт
  P("leave:manage", "leave", "Нэгжийн амралтын давхцлын дүрэм тохируулах"),
  P("leave:manage:unit", "leave", "Амралтын давхцлын дүрэм — зөвхөн өөрийн нэгж scope"),
  P("leave:read", "leave", "Амралтын календарь, үлдэгдэл, статистик — бүх байгууллага"),
  P("leave:read:unit", "leave", "Амралтын календарь + үлдэгдэл — зөвхөн өөрийн нэгж scope"),
  // Цагийн хуваарь
  P("schedule:manage", "schedule", "Цагийн хуваарийн тохиргоо (цагийн төрөл, тохируулга)"),
  P("attendance:manage", "attendance", "Ирцийн тохиргоо, импорт, бүх тайлан, засварын хүсэлт батлах"),
  P("attendance:manage:unit", "attendance", "Ирц — зөвхөн өөрийн нэгж, доод нэгжийн тайлан, засварын хүсэлт батлах"),
  P("attendance:kiosk", "attendance", "Ирцийн QR дэлгэц (kiosk) харуулах"),
  P("trip:manage", "trips", "Албан томилолт — бүх хүсэлтийг харах, батлах, цуцлах"),
  P("trip:manage:unit", "trips", "Албан томилолт — зөвхөн өөрийн нэгж, доод нэгжийн хүсэлтийг харах, батлах"),
  P("policy:manage", "policies", "Дүрэм, журам — үүсгэх, нийтлэх, архивлах, танилцсан бүх тайлан"),
  P("policy:report", "policies", "Дүрэм, журам — танилцсан бүх тайлан харах"),
  P("policy:report:unit", "policies", "Дүрэм, журам — зөвхөн өөрийн нэгж, доод нэгжийн танилцсан тайлан"),
  P("petition:register", "petitions", "Өргөдөл, гомдол — бүртгэх, өөрийн бүртгэснийг харах"),
  P("petition:manage", "petitions", "Өргөдөл, гомдол — бүгдийг иргэний мэдээлэлтэй нь харах, хуваарилах, хугацаа өөрчлөх, хаах, тохиргоо, тайлан"),
  P("petition:manage:unit", "petitions", "Өргөдөл, гомдол — зөвхөн өөрийн нэгж, доод нэгжийнхийг хуваарилах, хаах (иргэний мэдээлэлгүй)"),
  P("hse:manage", "safety", "Зөрчил, осол — бүх мэдээллийг осолдогчийн бүртгэлтэй нь харах, судлах хариуцагч томилох, залруулах арга хэмжээ өгөх, хаах, тайлан; хяналтын хуудас засах, үзлэг хийх"),
  P("hse:manage:unit", "safety", "Зөрчил, осол — зөвхөн өөрийн нэгж, доод нэгжийнх (осолдогчийн бүртгэлгүй), тэдгээрт үзлэг хийх"),
  P("hse:inspect", "safety", "ХАБЭА-н үзлэг — бүх нэгжид үзлэг хийх, илэрсэн зөрчилд арга хэмжээ өгөх (өөрийн үзлэгийг харна)"),
  P("schedule:manage:unit", "schedule", "Сарын хуваарь — зөвхөн өөрийн нэгж, доод нэгжийн ажилтан (D-29)"),
  // Даалгавар
  P("tasks:assign", "tasks", "Даалгавар өгөх"),
  P("tasks:assign:org", "tasks", "Байгууллагын хэмжээнд (дурын нэгжид) даалгавар өгөх", { implies: ["tasks:assign"] }),
  // Хурал
  P("meeting:manage", "meetings", "Хурал болон үүрэг үүсгэх, засах, устгах (өндөр эрх)"),
  P("meeting:evaluate", "meetings", "Хурлын үүргийн гүйцэтгэлийг үнэлэх"),
  // Үнэлгээ
  P("evaluation:manage", "evaluation", "Гүйцэтгэлийн үнэлгээ эхлүүлэх, удирдах (бүх org)"),
  P("evaluation:manage:unit", "evaluation", "Гүйцэтгэлийн үнэлгээ — зөвхөн өөрийн нэгж scope"),
  P("evaluation-config:read", "evaluation", "Үнэлгээний тохиргоо харах"),
  P("evaluation-config:update", "evaluation", "Үнэлгээний тохиргоо засах", { implies: ["evaluation-config:read"] }),
  // KPI / OKR / 360
  P("kpi:manage", "kpi", "KPI тодорхойлох, гараар утга оруулах"),
  P("kpi:read", "kpi", "KPI тайлан — бүх ажилтан"),
  P("kpi:read:unit", "kpi", "KPI тайлан — зөвхөн өөрийн нэгж + дэд нэгжийн ажилтан"),
  // Төлөвлөгөө (RM-01a)
  P("plan:manage", "plans", "Төлөвлөгөө, зорилт үүсгэх, хариуцагч оноох, биелэлт батлах (бүх org)"),
  P("plan:manage:unit", "plans", "Төлөвлөгөө — зөвхөн өөрийн нэгж + дэд нэгжийн төлөвлөгөө удирдах"),
  P("okr:manage", "okr", "OKR — байгууллага/нэгжийн зорилго, мөчлөг удирдах"),
  P("okr:manage:unit", "okr", "OKR — зөвхөн өөрийн нэгж + удам дахь зорилго удирдах"),
  P("okr:read", "okr", "OKR тайлан — бүх ажилтан"),
  P("okr:read:unit", "okr", "OKR тайлан — зөвхөн өөрийн нэгж + дэд нэгжийн ажилтан"),
  P("review:manage", "review", "360° санал — мөчлөг, ур чадвар, үнэлэгч томилох"),
  P("review:manage:unit", "review", "360° санал — зөвхөн өөрийн нэгж + удам дахь ажилтны мөчлөг удирдах"),
  // Харилцаа
  P("announcement:manage", "communication", "Зарлал нийтлэх, засах"),
  P("announcement:manage:unit", "communication", "Зарлал — зөвхөн өөрийн нэгж, доод нэгж рүү нийтлэх, засах (D-29)"),
  P("feed:moderate", "communication", "Мэдээллийн урсгалаас дурын пост/сэтгэгдэл устгах"),
  P("values:manage", "communication", "Байгууллагын үнэт зүйлс удирдах"),
  // Өдрийн мэдээ, ХАБЭА
  P("safety:manage", "briefing", "Аюулгүй ажиллагааны заавар засах"),
  P("safety:manage:unit", "briefing", "Аюулгүй ажиллагааны заавар — зөвхөн өөрийн нэгж + дэд scope"),
  P("briefing:report", "briefing", "Танилцсан тайлан — бүх байгууллага"),
  P("briefing:report:unit", "briefing", "Танилцсан тайлан — зөвхөн өөрийн нэгж + дэд scope"),
  // Файл
  P("files:manage", "files", "Файлын санд хавтас үүсгэх, файл хуулах, өөрийн файлыг удирдах"),
  P("files:admin", "files", "Файлын сангийн бүх файл/хавтсыг удирдах, эзэмшил шилжүүлэх", { implies: ["files:manage"], dangerous: true }),
  // Тест, тоглоом, судалгаа
  P("quiz:manage", "learning", "Асуултын сан, ангилал, тест удирдах"),
  P("quiz:take", "learning", "Тест өгөх (зөвхөн өөрт оногдсон тест)", { scope: "self" }),
  P("quiz:report", "learning", "Тестийн тайлан — бүх ажилтан"),
  P("quiz:report:unit", "learning", "Тестийн тайлан — зөвхөн өөрийн нэгж + дэд нэгжийн ажилтан"),
  P("compliance:exempt", "learning", "Заавал тестийн хандалтын хаалтаас чөлөөлөгдөх"),
  P("crossword:manage", "learning", "Үгийн сүлжээний асуултын сан удирдах"),
  P("wordsearch:manage", "learning", "Үг олдогын үгийн сан удирдах"),
  P("survey:manage", "learning", "Судалгаа үүсгэх, удирдах"),
  // Цол
  P("badge:manage", "badges", "Цол тохируулах, дахин тооцоолох, гараар олгох"),
  // Систем
  P("audit:read", "system", "Үйлдлийн лог (audit log) харах", { dangerous: true }),
  // Хүсэлт
  P("request:report", "requests", "Хүсэлтийн тайлан — бүх ажилтан"),
  P("request:report:unit", "requests", "Хүсэлтийн тайлан — зөвхөн өөрийн нэгж + дэд нэгжийн ажилтан"),
  P("request:manage", "requests", "Бүх хүсэлтийг харах, хүлээн авагчийг солих (Q-28)"),
];

/**
 * Keys that existed in earlier seeds but are referenced nowhere in code — removed by the
 * phase-4 permission migration (`scripts/dry-run/rbac-catalog-sync.ts`).
 */
export const RETIRED_PERMISSION_KEYS: readonly string[] = [
  "meetings:list", "meetings:create", "meetings:update", // superseded by meeting:manage / meeting:evaluate
  "users:delete",                                        // users are deactivated, never deleted
  "meeting:assign",                                      // obsolete; was only cleaned by scripts/seed.ts
];

export const PERMISSION_BY_KEY: ReadonlyMap<string, PermissionDef> = new Map(PERMISSIONS.map((p) => [p.key, p]));

// ── Default roles ────────────────────────────────────────────────────────────

export const ORG_ADMIN_ROLE_NAME = "org-admin";
export const HR_ROLE_NAME = "Хүний нөөцийн ажилтан";
export const EMPLOYEE_ROLE_NAME = "Ажилтан";
/** Kept in sync with `QUIZ_TAKER_ROLE_NAME` in `src/lib/quiz-taker-guard.ts` (asserted by test). */
export const QUIZ_TAKER_ROLE = "Тест өгөгч";

/**
 * HR role: hr:read/write plus the module read scopes it had through hr:read before D-28
 * (leave, children, briefing/KPI/quiz/request reports) — new orgs match migrated ones.
 */
const HR_ROLE_KEYS: readonly string[] = [
  "hr:read", "hr:write", "employee:read-own",
  "leave:read", "children:read", "briefing:report", "kpi:read", "quiz:report", "request:report", "okr:read",
];

export type DefaultRoleDef = { name: string; description: string; keys: readonly string[] };

/**
 * Org-admin: the phase-3 set (EVAL-007 parity) plus the explicit keys that replaced hidden markers
 * (Q-21: compliance:exempt, tasks:assign:org, vision:manage; D-17: files:admin). Deliberately NOT
 * "every org key": the `:unit` variants would narrow scope checks and delete keys were never granted.
 */
const ORG_ADMIN_KEYS: readonly string[] = [
  "organizations:list", "organizations:update", "vision:manage",
  "units:list", "units:create", "units:update", "units:toggle",
  "unit-types:list", "unit-types:create", "unit-types:update",
  "users:list", "users:create", "users:update", "users:toggle",
  "positions:list", "positions:create", "positions:update", "positions:delete",
  "roles:list", "roles:create", "roles:update",
  "hr:read", "hr:write", "hr:read-sensitive",
  "leave:manage", "leave:read", "children:read", "schedule:manage",
  "tasks:assign", "tasks:assign:org",
  "meeting:manage", "meeting:evaluate",
  "evaluation:manage", "evaluation-config:read", "evaluation-config:update",
  "kpi:manage", "kpi:read", "okr:manage", "review:manage", "plan:manage",
  "announcement:manage", "feed:moderate", "values:manage",
  "safety:manage", "briefing:report",
  "files:manage", "files:admin",
  "quiz:manage", "quiz:report", "compliance:exempt", "crossword:manage", "wordsearch:manage", "survey:manage",
  "badge:manage",
  "attendance:manage", "attendance:manage:unit", "attendance:kiosk",
  "trip:manage", "trip:manage:unit",
  "policy:manage", "policy:report", "policy:report:unit",
  "petition:register", "petition:manage", "petition:manage:unit",
  "hse:manage", "hse:manage:unit", "hse:inspect",
  "audit:read", "request:report", "request:manage",
];

export const DEFAULT_ROLES: readonly DefaultRoleDef[] = [
  { name: ORG_ADMIN_ROLE_NAME, description: "Байгууллагын администратор", keys: ORG_ADMIN_KEYS },
  { name: HR_ROLE_NAME, description: "Хүний нөөцийн модулийн бүрэн эрх", keys: [...HR_ROLE_KEYS] },
  { name: EMPLOYEE_ROLE_NAME, description: "Энгийн ажилтан — өөрийн мэдээлэл", keys: ["employee:read-own"] },
  { name: QUIZ_TAKER_ROLE, description: "Зөвхөн өөрт оногдсон тест өгөх (системийн бусад хэсэгт хандахгүй)", keys: ["quiz:take"] },
];

// ── Grant ceiling (AUTH-004, phase 3) ────────────────────────────────────────

export const PLATFORM_PERMISSION_KEYS: ReadonlySet<string> = new Set(
  PERMISSIONS.filter((p) => p.scope === "platform").map((p) => p.key),
);

export function isPlatformPermission(key: string): boolean {
  return PLATFORM_PERMISSION_KEYS.has(key);
}

/**
 * Narrow self-scoped keys (own profile, taking assigned quizzes) that an org-admin hands out via
 * the default HR / employee / quiz-taker roles without holding them — exempt from the ceiling.
 */
export const SELF_SCOPED_PERMISSION_KEYS: ReadonlySet<string> = new Set(
  PERMISSIONS.filter((p) => p.scope === "self").map((p) => p.key),
);

const UNIT_SUFFIX = ":unit";

/**
 * Convention (D-34): every `x:unit` key must be a strict subset of its base `x` — same actions, limited to the
 * grantee's own units (getUnitScopeIds) — and must not unlock anything `x` cannot. editorCanGrant relies on it;
 * catalog.test.ts checks that each `:unit` key has a base key.
 *
 * May a non-super-admin editor hand out `key`? Never a platform key; otherwise a key they hold, a
 * self-scoped key, or (D-34) the own-unit variant `x:unit` of an org-wide key `x` they hold — the unit
 * scope is a subset of the organization scope, so granting it gives away nothing the editor lacks.
 */
export function editorCanGrant(key: string, editorKeys: ReadonlySet<string>): boolean {
  if (isPlatformPermission(key)) return false;
  if (editorKeys.has(key) || SELF_SCOPED_PERMISSION_KEYS.has(key)) return true;
  if (key.endsWith(UNIT_SUFFIX)) {
    const base = key.slice(0, -UNIT_SUFFIX.length);
    return PERMISSION_BY_KEY.has(key) && PERMISSION_BY_KEY.has(base) && editorKeys.has(base);
  }
  return false;
}

/**
 * AUTH-004 ceiling for a non-super-admin editing or assigning a role: every key being ADDED must pass
 * editorCanGrant. Keys already on the role may stay or be removed. Returns the offending keys (empty = allowed).
 */
export function findUngrantableKeys(args: {
  addedKeys: string[];
  editorKeys: ReadonlySet<string>;
}): string[] {
  return args.addedKeys.filter((k) => !editorCanGrant(k, args.editorKeys));
}
