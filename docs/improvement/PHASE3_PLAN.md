# 3-р үе шат: Аюулгүй байдал ба өгөгдлийн тусгаарлалт — хэрэгжүүлэх төлөвлөгөө

Branch: `improve/phase-3-security` (master `e9185b8`-аас). Эх сурвалж: `audit/INDEX.md`-ийн В/Г ангиллын Ноцтой ба Дунд олдвор, `research/RBAC_PROPOSAL.md`-ийн А багц болон Б багцын хэсэг, D-06 ба D-08.
Бизнес логикийн олдворууд (LEAVE, MEET, EVAL, KPI, BADGE, HR-004, …) 4-р үе шатанд хийгдэнэ.

## Ажлын журам (засвар бүрт)
1. Засвар хийхэд холбогдох known-bug тест улаан болно → түүнийг жирийн тест болгоно. Known-bug тест байхгүй бол эхлээд тест бичнэ.
2. `npm run verify` ажиллуулна. Хандалтын baseline өөрчлөгдвөл ялгааг тайлбарлаж, зөвхөн хүлээгдэж буй өөрчлөлтийг шинэчилнэ.
3. Багц бүрийг тусдаа subagent давхар шалгана: анхны асуудал ба diff-ийг өгч, «бүрэн шийдэгдсэн эсэх, шинэ алдаа үүссэн эсэх»-ийг шалгуулна (PLAN §6).
4. Багц бүр тусдаа commit болж, `PROGRESS.md`-д тэмдэглэгдэнэ. Subagent-ууд 2–3-аар ажиллана (token журам).

## Багцууд (дарааллаар)

### 3.0 Хувилбарын шинэчлэл (D-06)
- DEP-001: `next` 16.2.6 → 16.4.5 (critical: RCE/SSRF/proxy bypass).
- DEP-002: `better-auth` minor шинэчлэл.
- `eslint-config-next`-ийг `next`-тэй ижил хувилбарт тааруулна.
- Шинэчлэлийн дараа бүх тест, guard e2e ажиллуулна. Production build-ийг `with-dev-env`-ээр хийнэ.

### 3.1 Нэвтрэлт ба session
- **SEC-001, PLAT-003/TASK-003:** layout-ийн `check*`/`getOverdueTasks` функцүүдийг `"use server"`-гүй `server-only` модуль руу шилжүүлнэ. `getUnitTypes` болон `collectDescendantUnitIds`-д userId/orgId-г параметрээс биш session-оос авна. Статик тестийн known-list хоосон болно.
- **SEC-004/AUTH-002, HR-003, Q-22:**
  - sign-in hook имэйлийг жижиг үсгээр харьцуулна;
  - `requireSession`/`getMyPermissions` нь хэрэглэгч болон байгууллага идэвхтэй эсэхийг шалгана (super-admin-аас бусад).
- **Q-23:** хэрэглэгчийг идэвхгүй болгох, дүр өөрчлөх, админ нууц үг сэргээх бүрт тухайн хэрэглэгчийн бүх session устгана.
- **AUTH-001:** `forceChangePassword` одоогийн нууц үг болон `mustChangePassword` төлвийг шалгана.
- **AUTH-008:** `disableSignUp` тохируулна, sign-in rate limit-ийг тодорхой тохиргоогоор хийнэ.
- **AUTH-009:** `mustChangePassword` ба no-access gate-ийг server action түвшинд мөрдүүлнэ (нэгдсэн helper).

### 3.2 Эрхийн систем — RBAC_PROPOSAL А багц
- **Б багцын эхний хэсэг:** `src/lib/rbac/catalog.ts` файлд эрх бүрийн `scope: "platform" | "org"`-ийг тодорхойлно.
- **AUTH-004:** эрх олгох тааз нэвтрүүлнэ. Хэрэглэгч зөвхөн өөрт байгаа эрхийг олгоно, `platform` эрхийг org-admin олгож чадахгүй.
- **AUTH-003/Q-24:** дүрийн байгууллага = хэрэглэгчийн байгууллага эсвэл системийн дүр байх ёстой. Одоо байгаа зөрүүтэй оноолтыг **dry-run тайлангаар** гаргана.
- **SEC-005 (D-08 а):** super-admin хэрэглэгчийг зөвхөн super-admin засах, нууц үг сэргээх, идэвхгүй болгох, дүрийг нь өөрчлөх боломжтой.
- **AUTH-005:** `getUserRoles`-ийг байгууллагаар шүүнэ.
- **UNIQUE хязгаарлалт:** `role_permissions(role_id, permission_id)` ба `user_roles(user_id, role_id)`. Давхар мөрийг **dry-run**-аар гаргаж, migration хийнэ.
- **EVAL-007:** UI-аар үүсгэсэн байгууллагын org-admin-ийн эрхийг seed-тэй тэнцүүлнэ (`default-roles.ts`).

### 3.3 Байгууллага хоорондын тусгаарлалт (app-level)
- Нэг helper үүсгэнэ: `assertSameOrg(table, id, orgId)`. Үүнийг cross-tenant FK шалгалтад ашиглана: ORG-001, ORG-003, HR-006, SCHED-007, TASK-002, CHAT-003, CHAT-004.
- **HR-002:** `:unit` эрх нь бусад ажилтны мэдээллийг хүрээгүйгээр уншдаг. Үүнийг хүрээгээр хязгаарлана.
- **MEET-002, QUIZ-004, CHAT-009:** илүүдэл мэдээлэл ил гаргахгүй.
- **SEC-005-ийн үлдэгдэл** (3.2-ын шалгалтаар илэрсэн): `employee-details.ts`, `employee-extra.ts` дахь HR mutation-ууд болон `approveChangeRequest` super-admin-ий HR өгөгдлийг өөрчилж чадна → `assertMayManageUser` нэмнэ. Мөн `employee-employment.ts`-ийн `catch {}` нь FORBIDDEN-ийг нуудаг.
- **ORG-002:** холбоотой өгөгдөлтэй (гишүүд, томилгоо, ХАБЭА, амралтын дүрэм) нэгжийг устгахыг хориглоно, чимээгүй cascade хийхгүй.

### 3.4 Файл ба upload (Q-33)
- Нэгдсэн `validateUpload` helper (төрөл, magic bytes, хэмжээ, өргөтгөл) ба зөв `bodySizeLimit` (FILE-001).
- Замын traversal: HR-001/PLAT-001 (`folder`), QUIZ-006 (`unlink`). `src/lib/storage/local.ts`-д ерөнхий хамгаалалт нэмнэ.
- Клиентээс ирсэн URL/мета-д итгэдэг газрууд: PLAT-002, ANN-002/003, CHAT-001, LET-001, FEED-002, REQ-005.
- Файлд хандах эрх: FILE-005, FILE-006, REQ-002 — entity түвшний шалгалт.

### 3.5 Мэдээлэл ил гарах ба XSS
- **QUIZ-002, QUIZ-003, SEC-006:** зөв хариулт ил гарах.
- **R360-001:** мөчлөг хаагдахаас өмнө үр дүн харагдахгүй.
- **XSS:** QUIZ-011 (гэрчилгээ), BRIEF-005 (sanitizer `class`), DEP-003 (dompurify тохиргоо).
- **CHAT-007 ба SSE:** нээлттэй stream (chat, live quiz, wordsearch) үе үе `isAccountActive`-ийг дахин шалгаж, идэвхгүй болмогц тасарна (3.1-ийн шалгалтаар илэрсэн).
- **CODE-002:** `err.message`-ийг хэрэглэгчид буцаадаг 52 газрыг ерөнхий Монгол мессежээр сольж, алдааг server log-д бичнэ.

### 3.6 Хуудасны хамгаалалт
- **SEC-002/003, ORG-007:** админ хуудсуудад `requirePermission` + `guard()` нэмнэ. `Promise.all` доторх race-ийг (`/work-schedule/positions`) засна.
- HR-014, LEAVE-008, SCHED-009, WS-002, QUIZ-010: эрхгүй үед 500 биш `/forbidden` харуулна.
- Хандалтын baseline өөрчлөгдөнө (5xx → forbidden). Ялгааг жагсааж тайлбарлана.

### 3.7 RLS — эмзэг ~10 хүснэгт (Q-19) — **SQL-ийг урьдчилан батлуулна**
- Дизайн: тусдаа app DB role (`NOBYPASSRLS`), `FORCE ROW LEVEL SECURITY`, транзакц бүрт `set_config('app.org_id', …, true)`, Drizzle-д `withOrg(tx => …)` wrapper.
- Нэр дэвшигч хүснэгтүүд: users, employee_profiles, user_roles, roles, attachments, notifications, audit_logs, chat_messages, letters, annual_leave_requests. Эцсийн жагсаалтыг дизайнтай хамт танилцуулна.
- **Эхлээд** дизайн, бүх SQL болон эргүүлэх (rollback) SQL-ийг танд үзүүлнэ. Таны зөвшөөрлийн дараа dev DB дээр хэрэгжүүлж, guard e2e-ээр шалгана.

### 3.8 Ops hardening
- OPS-005/PLAT-005: security headers (`next.config`).
- OPS-004: Dockerfile-д non-root, HEALTHCHECK.
- **D-18 / FILE-001:** нэвтрэлтийг body уншихаас өмнө шалгадаг, диск рүү stream хийдэг upload route (`/api/uploads`, модуль бүрийн `validateUpload` preset). 6MB-аас том файлыг (баримт 20MB, файлын сан/видео 50MB) тэр route руу шилжүүлнэ. Server action-ий `bodySizeLimit` 6MB хэвээр.
- **Rate limit-ийн IP** (3.1-ийн шалгалтаар илэрсэн): Better-Auth IP-г `x-forwarded-for`-оос авдаг. Reverse proxy байхгүй тул клиент үүнийг хуурамчаар илгээж хязгаарыг тойрч чадна. Docker Desktop NAT-ийн улмаас бүх хэрэглэгч нэг IP-тэй харагдах эрсдэл ч бий. `advanced.ipAddress` эсвэл reverse proxy, мөн sign-in хязгаарыг 200 хэрэглэгчид тааруулна. Production-ий сүлжээний бүтцийг тантай тулгана.

## 4-р үе шатанд шилжсэн
- HR-003 / Q-35: ажлаас гарах огноо ирэхэд `is_active=false` болгож, session устгах. Огнооноос хамаарсан бизнес дүрэм тул 4-р үе шатанд. Одоогоор `is_active=false` болсон хэрэглэгч л хаагдана.
- 3.5-ын шалгалтаар илэрсэн хариулт ил гарах бизнес дүрмүүд: дадлагын горим нь жинхэнэ/заавал тесттэй ижил сангаас (ангилал+түвшин) асуулт сугалдаг тул хариултыг цуглуулж болно; live тэмцээнд `answer_confirmed` оноо асуулт явагдаж байхад ирдэг; crossword нэг удаагийн тоглолт дуусмагц бүх үгийг харуулдаг (тоглоом нээлттэй үед бусдад дамжуулж болно).
- LEAVE-008-ийн үлдэгдэл (3.6-ын шалгалт): `getYearlyLeaveStats` амралтыг зөвхөн үндсэн нэгжээр тоолдог, ажилтны тоо хавсран томилгоог оруулдаг (Q-31 зөрүү); нэгж сонгоход доод нэгжийг оруулдаггүй (календарь оруулдаг).
- (8-р үе шат, PERF-001-тэй хамт) RLS-ийн гүйцэтгэл: `isSuperAdmin` cache-гүй, `requirePermission` нэг дуудлагад 2 транзакц; `approveLeaveRequest`-ийн withOrg дотор глобал db-ийн нэмэлт холболт (pool exhaustion онолын эрсдэл).
- (8-р үе шат, D-21-тэй хамт) 3.8-ын шалгалт: `/api/uploads`-д хэрэглэгч/байгууллагын квот, зэрэг upload-ийн хязгаар, хавсаргаагүй (өнчин) файл цэвэрлэх sweep; `registerRepositoryFile`-д давхар бүртгэлийн race (unique index).
- AUTH-009-ийн чөлөө ба compliance gate-ийг action түвшинд мөрдүүлэх нь бизнес дүрэм. Түр нууц үгийн gate 3.1-д хийгдсэн.

## Танаас зөвшөөрөл авах цэгүүд (явцын дунд асууна)
1. **3.2:** UNIQUE ба Q-24 цэвэрлэгээний dry-run тайлан, migration SQL.
2. **3.6:** хандалтын baseline-ийн өөрчлөлтийн жагсаалт.
3. **3.7:** RLS дизайн ба SQL. Хамгийн том архитектурын өөрчлөлт.
4. `user_roles.org_unit_id` баганыг хасах (Q-20). 3.2-ын migration-тай хамт хийхийг санал болгож байна.

## Дуусгах шалгуур
- Энэ төлөвлөгөөнд орсон бүх олдворын known-bug тест жирийн тест болж, `KNOWN_BUGS.md`-ээс хасагдсан.
- `npm run verify --e2e` ногоон, CI ногоон. Хандалтын baseline шинэчлэгдсэн, ялгаа нь баримтжуулагдсан.
- Багц бүр давхар шалгагдсан. `PR_phase-3.md` бэлэн.
