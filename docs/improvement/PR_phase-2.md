# PR: improve/phase-2-tests → master

## Товч
Сайжруулалтын 2-р үе шат буюу хамгаалалтын тест. Засвар эхлэхээс өмнө одоогийн ажиллагааг тестээр бэхэлсэн. **Апп-ын ажиллагаа өөрчлөгдөөгүй.** Server action доторх логикийг цэвэр функц болгон гаргасан нь цорын ганц кодын өөрчлөлт. Гаргалт бүрийг тусдаа subagent ажиллагаа ижил эсэхээр давхар шалгасан (PLAN §6).

## Өөрчлөлтүүд
- **Unit тест:** 11 → 39 файл, 219 → 414 тест. Нэмж 43 нь «мэдэгдэж буй алдаа» (`it.fails`).
  - `src/test-utils/known-bug.ts`: `knownBug(id, …)`. Алдаа засагдмагц тест улаан болж, жирийн тест болгохыг сануулна.
  - Бизнесийн дүрэм Q-01…61 бүгд хамрагдсан (`RULE_COVERAGE.md`, 156 мөр): pass 40, known-bug 26, e2e/гар 14, хэрэгжээгүй 27, гаргаагүй 49. Гаргаагүй мөр бүрт шалтгаан бичигдсэн.
  - Гаргасан цэвэр функцүүд (`src/lib/`): leave, hr, briefing, work-schedule, notifications, kpi, meetings, evaluations, badges, review, quiz, crossword, survey, rbac, org-structure, tasks, requests, letters, files. Production тэдгээрийг дуудна, зөвхөн тест дууддаг export байхгүй.
- **Статик хамгаалалт** (`tests/unit/static-guards.test.ts`):
  - guard-гүй server action: SEC-001-ийн 6 ба PLAT-003, known-bug болгож тэмдэглэсэн.
  - client-ээс ирэх `organizationId` параметр: 10 суурь.
  - arbitrary өнгө: 0.
  - Эдгээрээс шинэ зөрчил нэмэгдвэл тест унана.
- **Guard e2e** (`tests/e2e/guard/`, Playwright project `guard`, нийт 35 тест):
  - нэвтрэлт: идэвхгүй хэрэглэгч нэвтрэхгүй, SEC-004 known-bug;
  - 5 үүрэг × 101 хуудасны хандалтын матриц (`access-baseline.json`);
  - Б байгууллагаас А-гийн id-тай хуудсанд хандах cross-org тусгаарлалт (алдагдал 0);
  - SEC-001-ийг хуурамч cookie-ээр шууд дуудах;
  - гол 7 урсгал: tasks, meetings, leave, announcements, requests, surveys, hr. Тест бүр өөрийн өгөгдлөө цэвэрлэнэ;
  - light/dark visual regression: 15 хуудас ба login, 1440/390 өргөнд, 60 snapshot (win32, D-13).
- **CI ба шалгалт:**
  - `.github/workflows/ci.yml`: Postgres 16 service, түр нууц утга, `db:push`, `seed:test`, tsc, lint, unit, build, guard e2e.
  - `npm run verify`: локал нэгдсэн шалгалт. `npm run test:e2e`.
- **ESLint** (CODE-001, D-14): flat config засагдсан. Одоо байгаа 137 алдааг `eslint-suppressions.json`-д суурь болгон хадгалсан, шинэ алдаа гарвал унана.
- **Аюулгүй байдал ба ops** (D-05, remote үүсгэхээс өмнө):
  - git түүхээс DB dump, `public/uploads/**`, push логуудыг хассан.
  - `.claude/settings.json`-д ил байсан **production DB нууц үгийг** түүхээс `REDACTED` болгосон. Түүнийг агуулсан 5 psql allow мөрийг хассан.
- **Бүртгэлүүд:** `KNOWN_BUGS.md` (34 олдвор, 46 тест), `RULE_COVERAGE.md`, `phase2/coverage-U1…U4.md`, `PHASE2_PLAN.md`, DECISIONS D-13…D-17.

## Давхар шалгалтаар засагдсан зүйлс
- Зөвхөн тест дууддаг функцүүдийг (амралтын эрхийн 10/6 сарын дүрэм) бодит кодтой холбосон. Холбох боломжгүйг (`retirementAgeFor`) хассан.
- `startReviewCycle`-д төлвийн шалгалт анхных шигээ query-ээс өмнө ажиллана.
- `writeFulfillment` алдааг мессежийн текстээр биш, `reason` кодоор ялгадаг болсон.
- MEET-007: production бодит утгыг дамжуулдаг болсон.
- FILE-002: known-bug засварыг эрх тэлэх чиглэл рүү түлхэж байсан тул хассан (D-17).
- AUD-001/002: production-д байхгүй параметр дээр суурилсан known-bug-ийг хассан.
- CW-002-ийн хоёр тохиолдлыг тусад нь тэмдэглэсэн.

## Анхаарах
- **Production DB нууц үг** өмнө нь git-д байсан. Хуучин түүх `D:\taskflow-history-backup-2026-11-11.bundle`-д нууц үгтэйгээ үлдсэн. Нууц үгийг солих (rotate) болон bundle-ийг устгах эсэх нь таны шийдвэр.
- Visual snapshot нь зөвхөн Windows-д үүссэн. CI (Linux) дээр visual тест алгасагдана.
- Visual болон access baseline нь seed өгөгдлөөс хамаардаг. Эрх эсвэл UI-г зориуд өөрчилбөл дахин үүсгэнэ:
  - `UPDATE_ACCESS_BASELINE=1 npm run test:e2e -- access`
  - `npm run test:e2e -- visual --update-snapshots`
- SEC-002 race: `/work-schedule/positions` нь эрхгүй хэрэглэгчид санамсаргүйгээр 403 эсвэл 500 өгдөг. Тест хоёуланг нь хүлээн зөвшөөрнө.
- Шинэ dependency нэмээгүй.

## Шалгалт
- tsc 0, `eslint .` 0 (суурь suppression-тэй), `vitest`: 414 давсан + 44 хүлээгдэж буй уналт.
- guard e2e: локалд дараалан 2 удаа 35/35 давсан.
- GitHub Actions CI ногоон (run 43113972496).
