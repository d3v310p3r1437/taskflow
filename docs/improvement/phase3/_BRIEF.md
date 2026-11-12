# 3-р үе шат — засварын subagent brief

Repo `D:\taskflow` (Next.js 16, Drizzle, Better-Auth 1.7, vitest, Playwright). Branch `improve/phase-3-security`. Чи нэг **багц** олдворыг засна (доор). Төлөвлөгөө: `docs/improvement/PHASE3_PLAN.md`. Олдворын дэлгэрэнгүй: `docs/improvement/audit/INDEX.md` → `docs/improvement/audit/sections/*.md`. Батлагдсан дүрэм: `docs/improvement/BUSINESS_RULES_ANSWERS.md`.

## Дүрэм
- Зөвхөн өөрийн багцын олдворыг зас. Хамрах хүрээг бүү тэл: шинэ боломж, UI дизайн өөрчлөлт, бизнесийн дүрмийн өөрчлөлт хийхгүй. Эргэлзээтэй бол зогсоод тайландаа асуулт болгон бич.
- Schema/migration, өгөгдөл өөрчлөх, шинэ dependency, config **хориотой**. Хэрэгтэй бол тайландаа санал болгон бич.
- Аюулгүй байдлын хэв маяг (одоо байгаа helper-уудыг ашигла):
  - `src/lib/rbac/index.ts`: `requireSession`, `requirePermission`, `requireAnyPermission`, `isSuperAdmin`, `getSessionOrgId`, `getActiveSession`, `assertMayManageUser`, `guard`.
  - Байгууллагын id-г **хэзээ ч** клиентийн параметрээс авахгүй (super-admin override-оос бусад). Бичлэгийн байгууллага = session-ий байгууллага эсэхийг шалга.
  - Хэрэглэгчид алдааг Монголоор харуулна. Дотоод `err.message`-ийг буцаахгүй.
- Засвар бүрт тест бич эсвэл одоо байгаа known-bug тестийг жирийн тест болго (`src/test-utils/known-bug.ts`, `tests/e2e/guard/fixtures.ts`). Цэвэр логик → vitest; DB/хандалт → боломжтой бол guard e2e (`tests/e2e/guard/`), үгүй бол тайландаа «e2e/гар» гэж бич.
- `tests/e2e/guard/access-baseline.json`-ийг бүү засварла. Хандалт өөрчлөгдвөл тайландаа route/хэрэглэгч/хуучин→шинэ гэж жагсаа.
- git commit/stash/branch, DB, dev server, `next build` **хориотой** (үндсэн session хийнэ).

## Дуусахаас өмнө
- `npx tsc --noEmit` 0, `npx vitest run` ногоон, `npx eslint <өөрчилсөн файлууд>` алдаагүй.
- Тайлан (Монголоор, ≤30 мөр): олдвор бүрийн төлөв (засагдсан / хэсэгчлэн / хийгээгүй + шалтгаан), өөрчилсөн файлууд, нэмсэн тестүүд, хүлээгдэж буй хандалтын өөрчлөлт, эргэлзээ.

## Багцууд
- **3.3 тусгаарлалт:**
  - ORG-001, ORG-003, HR-006, SCHED-007, TASK-002, CHAT-003, CHAT-004 — нийтлэг `assertSameOrg` хэв маяг (helper-ийг `src/server/queries/` эсвэл `src/lib/rbac/`-д);
  - HR-002 (`:unit` эрхийн хүрээ);
  - MEET-002, QUIZ-004, CHAT-009 (илүүдэл мэдээлэл ил гаргахгүй);
  - ORG-002 (холбоотой өгөгдөлтэй нэгжийг устгахыг хориглох, чимээгүй cascade-гүй);
  - SEC-005-ийн үлдэгдэл: `employee-details.ts`, `employee-extra.ts`, `employee-change-requests.ts#approveChangeRequest`-д `assertMayManageUser`; `employee-employment.ts`-ийн `catch {}` нь FORBIDDEN-ийг Монгол мессежээр гаргана.
- **3.4 файл:**
  - Нэгдсэн `validateUpload` (`src/lib/storage/` дотор: MIME + magic bytes + хэмжээ + өргөтгөл; хэмжээг Q-33-аас) → бүх upload action үүнийг ашиглана;
  - HR-001/PLAT-001 (`folder` traversal), QUIZ-006 (`unlink` traversal), `src/lib/storage/local.ts`-д замын хамгаалалт;
  - PLAT-002, ANN-002/003, CHAT-001, LET-001, FEED-002, REQ-005 (клиентээс ирсэн URL/мета-д итгэхгүй);
  - FILE-005, FILE-006, REQ-002 (файлд хандах/устгах эрх).
  - FILE-001 (`bodySizeLimit`) нь `next.config`-ийн өөрчлөлт тул тайландаа утгыг санал болгоно, бүү өөрчил.
