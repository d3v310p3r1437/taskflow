# 2-р үе шат: Хамгаалалтын тест — хэрэгжүүлэх төлөвлөгөө

Branch: `improve/phase-2-tests` (master `a6668e7`-аас, D-12). Зорилго: засвар эхлэхээс өмнө одоогийн ажиллагааг тестээр бэхлэх. **Ажиллагааг өөрчлөхгүй.**

## Одоогийн байдал (2026-11-11)
- vitest: 11 файл, 219 тест — бүгд ногоон (`src/lib/**`).
- Playwright: `tests/e2e/audit/*` (access, a11y, probe), `baseline/*` (perf, screenshots) — аудитын скрипт, assertion бага.
- Test seed: `npm run db:seed:test` — 2 байгууллага, үүрэг бүрт хэрэглэгч.
- `npm run lint` эвдэрсэн (CODE-001: FlatCompat circular JSON). GitHub remote байхгүй.

## Дэд алхмууд (дарааллаар, тус бүр тусдаа commit)

### 2.1 "Мэдэгдэж буй алдаа" конвенц
- vitest: `knownBug("LEAVE-001", "тайлбар", fn)` helper → `it.fails` ашиглана: одоо буруу ажиллаж байгаа тул тест **ногоон**; засвар хийгдэхэд улаан болж "жирийн тест болгож шилжүүл" гэж сануулна.
- Playwright: `test.fail()` + annotation `{ type: "known-bug", description: "SEC-001" }`.
- `docs/improvement/KNOWN_BUGS.md` — ID → тестийн байршил (скриптээр үүсгэнэ).

### 2.2 Гол логикийг цэвэр функц болгон гаргах (ажиллагаа өөрчлөхгүй)
Server action дотор шигтгэгдсэн тооцоо/төлөв/огноо/эрхийн логикийг `src/lib/<module>/` руу гаргаж, action нь тэр функцийг дуудна. Нэр, оролт, гаралт яг хэвээр. Нэр дэвшигчид:
- Эрх: permission key тааруулалт (`*`, `:unit` суффикс), super-admin шалгалт.
- Төлөв шилжилт: plan (draft→active→closed), task, meeting target (assigned→submitted→approved→evaluated, editAllowed), request/letter, fulfillment.
- Тооцоо: `calcAssignmentScore`, director tasks (done/(total−cancelled)), grade scale, evaluation criteria жин, plan_item жин/биелэлт %, KPI, 360, badge tier, quiz оноо.
- Огноо: амралтын ажлын өдөр (баяр/амралтын өдөр хасах), хугацаа хэтрэлт, period util, TZ (Q-50/51).
Нэг бүрчлэн гаргахын өмнө тухайн хэсэгт тест бичиж (characterization), гаргасны дараа ижил ногоон байгааг шалгана.

### 2.3 BUSINESS_RULES unit тест
- Q-01…Q-61 бүрт дор хаяж нэг тест (кодоор тестлэх боломжтой дүрэм). 506 тодорхой дүрмээс тооцоо/төлөв/эрх/огноотой холбоотойг хамруулна; UI-ийн текст, зөвхөн процессын дүрмийг алгасаж, `RULE_COVERAGE.md`-д "unit-аар тестлэх боломжгүй — e2e/гар" гэж тэмдэглэнэ.
- Аудитын А хэсгийн Ноцтой/Дунд олдвор бүр (LEAVE-*, MEET-*, EVAL-*, KPI-*, QUIZ-*, CW-*, WS-* …) → `knownBug` тест.

### 2.4 Статик хамгаалалт (vitest)
- `"use server"` файлын export хийсэн async функц бүр `requireSession`/`requirePermission`/батлагдсан guard дууддаг эсэх (SEC-001 ангилал). Одоогийн зөрчлүүд → нэрээр allowlist + known-bug; шинэ зөрчил гарвал тест унана.
- Арбитрар өнгө (`bg-[hsl(`) шинээр нэмэгдэхгүй байх (тоолуурын суурь).
- Client-ээс ирсэн `organizationId` параметрийг action авдаг эсэх (суурь тоо).

### 2.5 Тусгаарлалт ба эрхийн e2e
`access.spec.ts`-ийг assertion-тэй тест болгоно: 2 байгууллага × үүрэг бүр × хуудас → хүлээгдэж буй (200 / forbidden / redirect) матриц snapshot. Cross-org id-тай хуудас, server action-ыг шууд POST-оор дуудах (SEC-001, SEC-005, SEC-006) → `test.fail` known-bug.

### 2.6 Гол урсгалын e2e
Модуль бүрт 1 гол урсгал (~12): нэвтрэх, ажилтан үүсгэх (HR), даалгавар (үүсгэх→ахиц→дуусгах), хурлын үүрэг (хуваарилах→биелэлт→батлах→үнэлэх), төлөвлөгөө (draft→active, биелэлт), амралт (хүсэх→батлах, үлдэгдэл), үнэлгээ, тест өгөх, судалгаа, feed/зарлал, хүсэлт/албан бичиг, OKR. Тест бүр өөрийн өгөгдлийг үүсгэж, seed-ийг эвдэхгүй. Better-Auth rate limit → storageState-оор нэг удаа нэвтэрнэ.

### 2.7 Light/dark visual regression
Гол ~15 хуудас × light/dark × 1440/390. Тогтмол цаг (`page.clock`), анимаци унтраах, огноо/аватар mask. Dark нь одоогоор OS-ийг дагадаг (UI-005) тул `colorScheme: "dark"` эмуляцаар авна — 5-р үе шатны засварын дараа snapshot шинэчлэгдэх нь хүлээгдэж буй. Snapshot хадгалах — D-13.

### 2.8 CI ба локал шалгалт
- ESLint config засах (D-14) — зөвхөн тохиргоо, кодын lint алдааг 8-р үе шатанд.
- `scripts/verify.mjs` (`npm run verify`): tsc → lint → vitest → build (`with-dev-env`) → e2e. Remote байхгүй тул энэ нь гол шалгалт.
- `.github/workflows/ci.yml`: Postgres service + db:push + seed:test + бүх шалгалт; нууц утга GitHub Secrets-ээр. Remote нэмэгдэхэд ажиллана (D-15).

## Дуусгах шалгуур
- `npm run verify` бүхэлдээ ногоон (known-bug тестүүд ногоон).
- `RULE_COVERAGE.md`: Q-01…61 бүрийн хамралт; `KNOWN_BUGS.md`: ID ↔ тест.
- 2.2-ын гаргалт бүрийг тусдаа subagent давхар шалгана (ажиллагаа өөрчлөгдөөгүй эсэх, PLAN §6).
- `PR_phase-2.md` бэлтгэнэ.

## Шийдвэр шаардсан — DECISIONS D-13…D-16
