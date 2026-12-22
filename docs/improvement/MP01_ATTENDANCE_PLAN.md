# MP-01 Ирц / цаг бүртгэл (1-р шат) — хэрэгжүүлэх төлөвлөгөө

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ажилтан вэб товч, QR эсвэл төхөөрөмжийн файлаар ирц бүртгэж, систем хуваарь/чөлөө/баяртай тулгаж өдрийн төлөв, сарын табелийг гаргадаг `attendance` модуль.

**Architecture:** Зөвхөн түүхий бүртгэл (punch) хадгална; өдрийн төлөвийг уншихад цэвэр функцээр (`src/lib/attendance/`) тооцно. Хүлээгдэх цаг = батлагдсан сарын хуваарь → байхгүй бол байгууллагын үндсэн цаг. QR токен = HMAC (DB-д бичихгүй). RM-23-ийн 23 дахь модуль.

**Tech Stack:** Next.js 16, Drizzle, PostgreSQL RLS (stage 3, `withOrg`/`asOrg`), Zod, exceljs (байгаа), `qrcode` (шинэ — хэрэглэгч 2026-12-17 зөвшөөрсөн), vitest, Playwright guard.

**Spec:** `docs/improvement/MP01_ATTENDANCE_DESIGN.md` (батлагдсан 2026-12-17). §4 загвар, §6 миний шийдвэрүүд, §7 хэрэглэгчийн шийдвэр — бүгд заавал.

## Global Constraints
- Цагийн бүс `Asia/Ulaanbaatar` тогтмол: огноо/цагийг зөвхөн `src/lib/utils/tz.ts` (`ubDateOf`, `ubToday`, `ubStartOfDay`, `UB_OFFSET`)-ээр; CI UTC дээр ажилладаг тул тест бүр UB цагаар бичигдэнэ. Харуулахдаа `formatDate`/`formatDateTime`.
- Бүх шинэ хүснэгт: `organization_id NOT NULL` + `orgIsolation()`; production SQL `docs/improvement/migrations/mp01-attendance.sql` (FORCE RLS, `rm23-organization-modules.sql`-ийн загвар), `src/db/rls-tables.ts`, `scripts/rls-setup.ts` жагсаалт, `tests/integration/rls-db.test.ts`. Хоёр дахь `db:push` = "No changes".
- Модуль: registry-д `attendance` (label «Ирц», group `hr`, routes `["/attendance"]`, permissionPrefixes `["attendance:"]`, actionFiles = энэ төлөвлөгөөний action файлууд, apiRoutes `["attendance/export"]`, softRequires `["work-schedule","leave"]`). Action бүр `requireModule("attendance")` (static тест `tests/unit/module-guards.test.ts`).
- Эрх (catalog `src/lib/rbac/catalog.ts`, модуль «Ирц»): `attendance:manage` (тохиргоо, импорт, бүх тайлан, засвар батлах), `attendance:manage:unit` (нэгж + дэд нэгжийн тайлан, засвар батлах), `attendance:kiosk` (QR дэлгэц). org-admin-д гурвууланг нь. Энгийн ажилтан эрхгүйгээр өөрийгөө бүртгэж, өөрийн ирцийг харна.
- Анхдагч тохиргоо (мөргүй үед): 09:00–18:00, ажлын өдөр Да–Ба (`[1,2,3,4,5]`, ISO), `late_grace_min=0`, `early_grace_min=0`, `default_break_min=60`, `qr_only=false`, methods = web+qr+import.
- QR: 30 секундийн цонх, одоогийн + өмнөх цонх хүчинтэй, kiosk 25 секунд тутам шинэчилнэ. Ижил хүний 60 секунд доторх давхар вэб/QR бүртгэл татгалзагдана. `qr_only=true` → вэб товчийн бүртгэлийг сервер татгалзана.
- Засвар: 30 хоногоос хуучин өдөрт хүсэлтгүй; өөрийн хүсэлтийг батлахгүй; батлагдсан засвар тэр өдрийн ирсэн/явсан цагийг дарна.
- Импорт: CSV + xlsx (`exceljs`), ≤ 5 MB, файлын цаг = UB цаг, UNIQUE(user_id, punched_at, source) → давхар импорт idempotent.
- Мутаци бүр: Zod → эрх → `db.transaction` → `writeAuditLog` → `revalidatePath`. `void notify(...)` (засварын хүсэлт/шийдвэр).
- UI монгол, theme token л (`success|warning|danger|info` + `-subtle/-emphasis`), shared компонент (PageHeader, DataTable, EmptyState, ConfirmDialog, StatusBadge).
- `qrcode`-оос өөр шинэ dependency хориотой.

## Review Focus
1. **Шөнийн ээлж:** 20:00–08:00 ээлжтэй ажилтны 07:58-ийн бүртгэл өмнөх өдрийн «явсан» болно, дараагийн өдрийн «ирсэн» биш. → Task 1 тест `night shift punch belongs to previous day`.
2. **Ижил файлыг дахин импортлох:** шинэ мөр 0, алдаагүй. → Task 5 тест `reimport is idempotent`.
3. **Баяр/чөлөөтэй өдөр бүртгэлгүй:** «тасалсан» биш, «баяр»/«чөлөөтэй». → Task 1 тест.
4. **Хуваарь, профайлгүй ажилтан:** үндсэн цагаар тооцогдоно, бүгд «тасалсан» болохгүй. → Task 3 тест `user without profile uses default hours`.
5. **23:30 UB-ийн бүртгэл (UTC-д 15:30):** зөв өдөрт; QR өөр байгууллагын/хугацаа дууссан токен татгалзагдана. → Task 1 тест.

---

### Task 1: Цэвэр цөм — өдрийн төлөв, бүртгэл хуваарилах, QR токен

**Files:**
- Create: `src/lib/attendance/types.ts`, `src/lib/attendance/settings.ts`, `src/lib/attendance/day-status.ts`, `src/lib/attendance/qr-token.ts`
- Test: `src/lib/attendance/day-status.test.ts`, `src/lib/attendance/qr-token.test.ts`

**Interfaces:**
- Produces:
  - `type AttendanceSettings = { defaultStart: string /*"HH:MM"*/; defaultEnd: string; workWeekdays: number[]; lateGraceMin: number; earlyGraceMin: number; defaultBreakMin: number; qrOnly: boolean; methods: { web: boolean; qr: boolean; import: boolean } }`; `DEFAULT_ATTENDANCE_SETTINGS`.
  - `type ExpectedDay = { date: string; kind: "work" | "day_off" | "holiday" | "leave"; start?: Date; end?: Date; breakMin: number; source: "schedule" | "default" }` (start/end — UB цагаар бодсон Date, шөнийн ээлжид end = дараагийн өдөр).
  - `type Punch = { at: Date; source: "web"|"qr"|"import"|"correction"|"device" }`; `type Correction = { date: string; in?: Date; out?: Date }`.
  - `type DayStatus = "present"|"late"|"early_leave"|"late_early"|"absent"|"incomplete"|"pending"|"day_off"|"holiday"|"leave"`.
  - `type DayResult = { date; status: DayStatus; firstIn?: Date; lastOut?: Date; lateMin: number; earlyMin: number; workedMin: number; overtimeMin: number; sources: Punch["source"][] }`.
  - `buildExpectedDay(date: string, input: { schedule?: { isDayOff: boolean; start?: string; end?: string; breakMin?: number } | null; isHoliday: boolean; onLeave: boolean; settings: AttendanceSettings }): ExpectedDay` — дараалал: holiday → leave → schedule → default (ISO weekday `workWeekdays`-д байхгүй бол `day_off`).
  - `assignPunches(punches: Punch[], days: ExpectedDay[]): Map<string, Punch[]>` — work өдрийн цонх `[start−4h, end+6h]`; цонх давхцвал `start` нь илүү ойр өдөрт; цонхгүй бүртгэл (`day_off`/`holiday`/`leave`) → `ubDateOf(at)`.
  - `computeDay(day: ExpectedDay, punches: Punch[], correction: Correction | undefined, settings: AttendanceSettings, now: Date): DayResult` — firstIn/lastOut = эхний/сүүлийн (засвар байвал түүний in/out дарна); `workedMin = lastOut−firstIn − (worked > breakMin ? breakMin : 0)`; `overtimeMin = max(0, workedMin − (end−start−breakMin))`; non-work өдрийн бүртгэлийн бүх ажилласан минут = overtime; бүртгэлгүй work өдөр: `date === ubToday(now)` → `pending`, өмнөх → `absent`; 1 бүртгэл → `incomplete`.
  - `qrToken(secret: string, orgId: string, window: number): string` (HMAC-SHA256 base64url, 16 тэмдэгт); `currentWindow(now: Date): number` (= floor(ms/30000)); `verifyQrToken(secret, orgId, token, now): boolean` (одоогийн эсвэл өмнөх цонх, `timingSafeEqual`).

- [ ] **Step 1: Failing тестүүд** — `day-status.test.ts`: `holiday without punches is holiday not absent`; `leave day is leave`; `schedule day off is day_off`; `weekend default is day_off`; `on time 08:58–18:05 is present, overtime 5`; `09:07 with grace 5 is late 7`; `09:04 with grace 5 is present`; `single punch is incomplete`; `no punch yesterday absent, today pending`; `break 60 subtracted only when worked > 60`; `night shift punch belongs to previous day` (20:00–08:00, бүртгэл 19:55 ба дараа өглөө 07:58 → эхний өдөр present); `overlapping windows pick nearest start`; `correction overrides raw punches`; `punch on holiday counts as overtime`; `23:30 UB punch lands on that UB date`. `qr-token.test.ts`: `current and previous window valid`; `two windows old invalid`; `other org token invalid`; `tampered token invalid`.
- [ ] **Step 2:** `npx vitest run src/lib/attendance` → FAIL (модуль алга).
- [ ] **Step 3:** Дээрх signature-уудыг хэрэгжүүл (`node:crypto` HMAC).
- [ ] **Step 4:** `npx vitest run src/lib/attendance` → PASS.
- [ ] **Step 5: Commit** `feat(attendance): pure day-status, punch assignment, QR token`

### Task 2: Хүснэгт, RLS, registry, эрх

**Files:**
- Create: `src/db/schema/attendance.ts`, `docs/improvement/migrations/mp01-attendance.sql`
- Modify: `src/db/schema/index.ts`, `src/db/rls-tables.ts` (`mp01` бүлэг), `scripts/rls-setup.ts` (файлын жагсаалт), `src/lib/modules/registry.ts`, `src/lib/modules/registry.test.ts` (23 модуль), `src/lib/rbac/catalog.ts` (+ `PERMISSION_MODULES.attendance = "Ирц"`, org-admin default), `src/lib/default-roles.ts` хэрэв catalog-оос тусдаа бол
- Test: `tests/integration/rls-db.test.ts`

**Interfaces:**
- Produces (Drizzle): `attendanceSettings` (UNIQUE organization_id; баганууд Global Constraints-ийн анхдагчтай; `qr_secret varchar(64) NOT NULL` — үүсгэхэд `randomBytes(32).toString("hex")`), `attendancePunches` (user_id→users RESTRICT, punched_at timestamptz, direction `in|out|auto`, source `web|qr|import|correction|device`, ip, import_batch_id?, device_user_id?, created_by; UNIQUE(user_id, punched_at, source); index (organization_id, punched_at)), `attendanceDeviceUsers` (UNIQUE(organization_id, device_user_id), UNIQUE(organization_id, user_id)), `attendanceImportBatches` (file_name, row_count, inserted_count, skipped_count, mapping jsonb, uploaded_by), `attendanceCorrections` (work_date date, requested_in/out timestamptz?, reason text, status `pending|approved|rejected` statusCheck, reviewed_by/at, review_note). Төлөвийн жагсаалтууд `as const` + `statusCheck()`.
- Registry: `MODULE_KEYS`-д `"attendance"`, `actionFiles: ["attendance", "attendance-admin", "attendance-import", "attendance-corrections"]`.

- [ ] **Step 1: Failing тест** — `rls-db.test.ts`: `attendance tables have RLS enabled and forced` (5 хүснэгт); `an org sees only its own punches` (rm23 тестийн загвар). `registry.test.ts`: модулийн тоо 23.
- [ ] **Step 2:** `npm test -- registry` → FAIL.
- [ ] **Step 3:** Schema + SQL (BEGIN…COMMIT, idempotent `IF NOT EXISTS`, Rollback хэсэг) + registry + catalog.
- [ ] **Step 4:** `npm run db:push` дараа дахин `db:push` → "No changes"; `node scripts/with-dev-env.mjs npx tsx scripts/rls-setup.ts`; `npx tsx scripts/backfill-permissions.ts` (dev); `npm test`; `npm run test:db` → PASS.
- [ ] **Step 5: Commit** `feat(attendance): schema, RLS, module registry, permissions`

### Task 3: Сарын ачаалагч + ажилтны бүртгэл (вэб) + «Миний ирц»

**Files:**
- Create: `src/lib/attendance/load.ts`, `src/lib/attendance/scope.ts`, `src/server/actions/attendance.ts`, `src/lib/validators/attendance.ts`, `src/app/(app)/(guarded)/attendance/page.tsx` (+ `_components/MyAttendanceClient.tsx`, `loading.tsx`), dashboard карт `src/app/(app)/(guarded)/dashboard/_components/AttendanceCard.tsx`
- Modify: `src/app/(app)/(guarded)/dashboard/page.tsx` (модуль асаалттай үед л карт), nav (`settings-items`/sidebar — «Ирц» `/attendance`)
- Test: `src/lib/attendance/load.test.ts` (DB integration-ийг `tests/integration/attendance-db.test.ts`-д), e2e `tests/e2e/guard/flows/attendance.spec.ts`

**Interfaces:**
- Consumes: Task 1 бүх функц, Task 2 хүснэгт.
- Produces:
  - `getAttendanceSettings(orgId): Promise<AttendanceSettings & { qrSecret: string }>` (мөргүй бол анхдагч + шинэ мөр `onConflictDoNothing`-оор үүсгэнэ) — `load.ts`.
  - `loadAttendance(orgId: string, userIds: string[], from: string, to: string, now?: Date): Promise<Map<string /*userId*/, DayResult[]>>` — хуваарь: `monthly_schedules.status IN ('approved','locked')` ба `schedule_entries` (employee_id → `employee_profiles.user_id`), ээлжийн `break_minutes`; баяр `public_holidays`; чөлөө `annual_leave_requests.status='approved'` ба `employee_leaves` (`start_date ≤ d ≤ COALESCE(actual_end_date, expected_end_date, '9999-12-31')`); бүртгэл цонхны төлөө `from−1` … `to+1` өдөр; батлагдсан засвар.
  - `resolveAttendanceScope(userId, orgId): Promise<{ all: boolean; unitIds: Set<string> }>` — `src/lib/plans/scope.ts`-ийн загвар (`attendance:manage` → бүгд; `:unit` → `getUnitScopeIds`).
  - Actions (`"use server"`, `requireModule("attendance")`): `punchWeb(direction: "in"|"out"): ActionResult<{ at: string }>` (идэвхтэй хэрэглэгч, `methods.web`, `qrOnly` бол «Зөвхөн QR кодоор бүртгэнэ» алдаа, 60 секунд давхар хамгаалалт); `getMyToday(): ActionResult<{ expected: ExpectedDay; result: DayResult; canWeb: boolean }>`; `getMyMonth(month: string /*YYYY-MM*/): ActionResult<DayResult[]>`.

- [ ] **Step 1: Failing тестүүд** — integration: `draft schedule ignored → default hours`; `approved schedule day uses snapshot times`; `user without profile uses default hours`; `HR leave with null end covers future days`; `punchWeb rejects when qr_only`; `punchWeb rejects second punch within 60s`. e2e: ажилтан dashboard дээр «Ирлээ» дарахад цаг харагдана; `/attendance` сарын хүснэгт нээгдэнэ; модуль унтраалттай бол карт байхгүй, `/attendance` → `/module-disabled`.
- [ ] **Step 2:** тестүүд FAIL.
- [ ] **Step 3:** Хэрэгжүүл. Карт: өнөөдрийн хуваарь, «Ирлээ»/«Явлаа» (`qrOnly` бол «Үүдний QR кодыг уншуулна уу» текст), бүртгэгдсэн цаг. `/attendance`: сонгосон сарын өдөр бүрийн мөр (огноо, төлөв StatusBadge, ирсэн, явсан, хоцролт, ажилласан цаг) + нийлбэр.
- [ ] **Step 4:** `npm test`, `npm run test:db`, `npx playwright test --project=guard attendance` → PASS.
- [ ] **Step 5: Commit** `feat(attendance): web check-in, my attendance, dashboard card`

### Task 4: QR дэлгэц ба QR-аар бүртгэх

**Files:**
- Modify: `package.json` (`npm install qrcode` + `@types/qrcode` dev), `src/server/actions/attendance.ts`
- Create: `src/app/(app)/(guarded)/attendance/kiosk/page.tsx` (+ client), `src/app/(app)/(guarded)/attendance/qr/page.tsx`
- Test: `tests/integration/attendance-db.test.ts`, e2e `attendance.spec.ts`

**Interfaces:**
- Consumes: `qrToken/verifyQrToken/currentWindow` (Task 1), `getAttendanceSettings` (Task 3).
- Produces: `getKioskQr(): ActionResult<{ svg: string; expiresAt: string }>` (`attendance:kiosk`; URL = `${NEXT_PUBLIC_APP_URL}/attendance/qr?o=<orgId>&t=<token>`, `QRCode.toString(url, { type: "svg" })`); `punchQr(orgId: string, token: string): ActionResult<{ at: string }>` (сешний байгууллага = `orgId` байх ёстой, `methods.qr`, токен шалгах, 60 секунд хамгаалалт, source `qr`, direction `auto`).
- `/attendance/qr` хуудас: нэвтэрсэн хэрэглэгч ачааллахад `punchQr` дуудаж үр дүнг (амжилт/«QR кодын хугацаа дууссан, дахин уншуулна уу») томоор харуулна. Kiosk: бүтэн дэлгэц, байгууллагын нэр, цаг, QR; 25 секунд тутам `getKioskQr`.

- [ ] **Step 1: Failing тест** — `punchQr accepts current token`; `punchQr rejects token of another org`; `punchQr rejects expired token`; `kiosk requires attendance:kiosk`.
- [ ] **Step 2:** FAIL. **Step 3:** хэрэгжүүл. **Step 4:** `npm test`, `npm run test:db`, e2e → PASS.
- [ ] **Step 5: Commit** `feat(attendance): rotating QR kiosk and QR check-in`

### Task 5: Тохиргоо, төхөөрөмжийн ID, файл импорт

**Files:**
- Create: `src/server/actions/attendance-admin.ts`, `src/server/actions/attendance-import.ts`, `src/lib/attendance/import-parse.ts` (+ test), `src/app/(app)/(guarded)/attendance/settings/page.tsx`, `src/app/(app)/(guarded)/attendance/import/page.tsx` (+ client-ууд)
- Test: `src/lib/attendance/import-parse.test.ts`, `tests/integration/attendance-db.test.ts`

**Interfaces:**
- Produces:
  - `updateAttendanceSettings(input)` (`attendance:manage`; Zod: HH:MM, `defaultEnd ≠ defaultStart`, grace 0–120, break 0–180, weekdays ⊂ 1..7 ≥1); `rotateQrSecret()`.
  - `listDeviceUsers()`, `setDeviceUser(userId, deviceUserId | null)`.
  - `type ImportMapping = { deviceIdCol: number; dateTimeCol?: number; dateCol?: number; timeCol?: number; hasHeader: boolean }`; `parseAttendanceFile(buf: Buffer, fileName: string, mapping: ImportMapping): { rows: { deviceUserId: string; at: Date }[]; errors: { row: number; message: string }[] }` (CSV/xlsx exceljs-оор; `yyyy-MM-dd HH:mm[:ss]`, `yyyy/MM/dd`, `dd.MM.yyyy`; цаг UB). `guessMapping(headerRow: string[]): ImportMapping | null`.
  - `previewImport(formData)` → `{ matched: number; unmatchedDeviceIds: string[]; duplicates: number; sample: … }` (бичихгүй); `commitImport(formData)` → batch мөр + punches `onConflictDoNothing`, `{ inserted, skipped }`; сервер файлыг дахин parse хийнэ (preview-д итгэхгүй), magic bytes + 5 MB.

- [ ] **Step 1: Failing тест** — parse: `parses combined datetime column`; `parses separate date and time`; `rejects unparseable time with row number`; `guesses ZKTeco-like header`. integration: `reimport is idempotent` (2 дахь commit → inserted 0); `unmatched device ids are reported and skipped`; `settings validation rejects end == start`.
- [ ] **Step 2:** FAIL. **Step 3:** хэрэгжүүл (тохиргооны хуудас: цаг, ажлын өдрүүд, тэвчих, завсарлага, «Зөвхөн QR-аар» switch, аргууд, төхөөрөмжийн ID хүснэгт; импорт: файл → багана тааруулах → урьдчилан харах → ConfirmDialog → хэрэгжүүлэх; mapping-ийг сүүлийн batch-аас санал болгоно). **Step 4:** тестүүд PASS.
- [ ] **Step 5: Commit** `feat(attendance): settings, device ids, file import`

### Task 6: Засварын хүсэлт, табель, Excel экспорт

**Files:**
- Create: `src/server/actions/attendance-corrections.ts`, `src/app/(app)/(guarded)/attendance/report/page.tsx` (+ client), `src/app/(app)/(guarded)/attendance/corrections/page.tsx`, `src/app/api/attendance/export/route.ts`, `src/lib/attendance/timesheet.ts` (+ test)
- Test: `src/lib/attendance/timesheet.test.ts`, `tests/integration/attendance-db.test.ts`, e2e

**Interfaces:**
- Produces:
  - `requestCorrection({ workDate, requestedIn?, requestedOut?, reason })` (өөрөө; ≤ 30 хоног, ирээдүй биш, нэг өдөрт нэг `pending`; менежерүүдэд `notifyMany`); `reviewCorrection(id, decision: "approved"|"rejected", note?)` (scope-д багтах, өөрийнх биш; батлахад `source=correction` punch-ууд үүснэ; хүсэгчид `notify`); `listCorrections(status?)`.
  - `type TimesheetRow = { userId; name; unit; days: DayResult[]; totals: { workDays: number; present: number; lateCount: number; lateMin: number; absent: number; leave: number; workedHours: number; overtimeHours: number } }`; `summarizeTimesheet(results: Map<string, DayResult[]>, users): TimesheetRow[]`.
  - `getTimesheet(month, unitId?)` (scope-оор шүүнэ).
  - `GET /api/attendance/export?month=YYYY-MM&unit=` — xlsx (мөр = ажилтан, багана = өдөр бүрийн товч тэмдэг + нийлбэр), `requireModule` 404 + эрхгүй 403.

- [ ] **Step 1: Failing тест** — timesheet: `totals count late days and minutes`; `leave and holiday not counted absent`. integration: `cannot approve own correction`; `correction older than 30 days rejected`; `unit manager cannot review outside scope`; `approved correction changes day result`. e2e: менежер `/attendance/report`-оос табель харж Excel татна.
- [ ] **Step 2:** FAIL. **Step 3:** хэрэгжүүл (табель: ажилтан × өдөр, өнгөт тэмдэг — present `success`, late/early `warning`, absent `danger`, leave/holiday `info`, day_off саарал; хэрэглэгч дээр дарахад тэр сарын дэлгэрэнгүй). **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(attendance): corrections, timesheet, Excel export`

### Task 7: KPI холболт, баримт, бүрэн шалгалт

**Files:**
- Modify: `src/lib/kpi/metrics.ts` (`attendance` метрик), `src/lib/kpi/metric-defs.ts` (тайлбар), `CLAUDE.md`, `docs/improvement/ROADMAP.md` (RM-02 → MP-01 1-р шат), `docs/improvement/PROGRESS.md`
- Create: `docs/improvement/PRODUCTION_ROLLOUT_mp01.md` (SQL → image → backfill-permissions → smoke; `qrcode` package-lock-д)
- Test: `src/lib/kpi/*.test.ts` эсвэл integration

**Interfaces:**
- Consumes: `loadAttendance`.
- `attendance` метрик: байгууллагад `attendance` модуль асаалттай бол = хугацаан доторх `kind="work"` өдрүүдээс `present|late|early_leave|late_early|incomplete` төлөвтэйн тоо; унтраалттай бол одоогийн `workDayCount` хэвээр (batch ба нэг хүний хувилбар хоёулаа).

- [ ] **Step 1: Failing тест** — `attendance metric uses real days when module enabled`; `falls back to scheduled work days when disabled`.
- [ ] **Step 2:** FAIL. **Step 3:** хэрэгжүүл + баримт. **Step 4:** `npm run verify -- --e2e` → бүгд ногоон.
- [ ] **Step 5: Commit** `feat(attendance): KPI attendance from real data; docs + rollout`
