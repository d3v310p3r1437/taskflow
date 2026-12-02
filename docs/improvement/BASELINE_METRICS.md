# Суурь хэмжилт (Baseline) — 2026-11-05

Орчин: энэ машин, тусгаарлагдсан dev DB (`taskflow-dev-db`, `127.0.0.1:5434`), `npm run db:seed:test`-ийн өгөгдөл
(2 байгууллага × 9 хэрэглэгч — өгөгдөл бага тул query-ийн хугацаа бодит ачааллыг төлөөлөхгүй).
Production build (`next build --turbopack`), `next start -p 3001`, `.env`-ийн утгууд процессын орчинд
(`.env.production`-оос давуу). Branch `improve/phase-0-baseline`.

## 1. Код чанар
| Шалгалт | Үр дүн |
|---|---|
| TypeScript (`npx tsc --noEmit`) | **0 алдаа** |
| Unit тест (`npm test`, vitest) | **11 файл, 219 тест — бүгд давсан** |
| ESLint (`npm run lint`) | **Ажиллахгүй** — config crash: `FlatCompat` + `next/core-web-vitals` → "Converting circular structure to JSON" (`eslint.config.mjs`). Алдааны тоог хэмжих боломжгүй. |
| Build | Амжилттай (exit 0), 1 анхааруулга: `/quiz`, `/crossword/report`, `/wordsearch/report` статик render үед `headers` ашигласан тухай (Dynamic server usage) |
| E2E тест | Байхгүй байсан. Энэ үе шатанд `tests/e2e/baseline/` (screenshot, perf) нэмэгдсэн |

## 2. Bundle
| Үзүүлэлт | Утга |
|---|---|
| `.next/static/chunks` нийт | 9.5 MB (JS 8.9 MB / 163 файл, CSS 159 KB) |
| Хамгийн том chunk | 909 KB (`xlsx` + `exceljs`), 576 KB (`mammoth`), 412 KB (`tiptap`/`prosemirror`), 409 KB, 402 KB |
| Хуудас ачаалахад татагдах JS (median, доорх хүснэгт) | ихэнх хуудсанд 383–510 KB |

## 3. Хуудасны гүйцэтгэл (desktop 1440, нэвтэрсэн org-admin, 3 ачааллын median, мс)
Хэрэгсэл: Playwright Navigation/Paint/LCP timing (`tests/e2e/baseline/perf.spec.ts`; Lighthouse ашиглаагүй — D-01).
Түүхий өгөгдөл: `docs/improvement/screenshots/baseline/perf.json`.

| Route | TTFB | FCP | LCP | DCL | Load | JS KB | Нийт KB | Хүсэлт |
|---|---|---|---|---|---|---|---|---|
| /dashboard | 95 | 288 | 288 | 145 | 342 | 383 | 512 | 68 |
| /hr | 75 | 268 | 268 | 110 | 294 | 392 | 550 | 103 |
| /hr/dashboard | 100 | 332 | 624 | 226 | 402 | 510 | 654 | 72 |
| /tasks | 9 | 76 | 76 | 36 | 141 | 155 | 207 | 14 |
| /meetings | 76 | 244 | 244 | 117 | 305 | 383 | 515 | 73 |
| /leave | 61 | 204 | 204 | 89 | 250 | 466 | 592 | 71 |
| /announcements | 63 | 256 | 256 | 96 | 274 | 395 | 554 | 79 |
| /evaluations | 72 | 228 | 228 | 104 | 281 | 406 | 534 | 71 |
| /work-schedule | 59 | 220 | 220 | 93 | 279 | 453 | 580 | 71 |
| /feed | 68 | 316 | 316 | 103 | 325 | 399 | 528 | 70 |
| /chat | 65 | 208 | 208 | 99 | 266 | 397 | 522 | 70 |
| /quiz | 57 | 180 | 180 | 87 | 231 | 392 | 520 | 73 |
| /okr | 75 | 272 | 272 | 114 | 344 | 423 | 550 | 73 |
| /kpi | 61 | 216 | 632 | 97 | 268 | 406 | 533 | 72 |
| /users | 82 | 304 | 304 | 125 | 354 | 391 | 539 | 91 |
| /units | 97 | 280 | 280 | 134 | 323 | 387 | 556 | 120 |
| /audit-logs | 86 | 260 | 260 | 121 | 304 | 388 | 517 | 69 |

Тэмдэглэл: `/tasks` бусдаас эрс бага (14 хүсэлт, TTFB 9 мс) — шалтгаан тодорхойгүй (redirect эсвэл өөр layout байж магадгүй), 1-р үе шатанд шалгана.

## 4. Өгөгдлийн сангийн ачаалал (`pg_stat_statements`, dev DB)
Screenshot ажиллуулалтын үеэр (~824 нэвтэрсэн хуудас ачаалал): **311 өвөрмөц query, 30 972 дуудлага → нэг хуудсанд ≈ 37 query.**
Өгөгдөл бага тул нэг query-ийн дундаж хугацаа < 2 мс; тиймээс **дуудлагын тоо** гол суурь үзүүлэлт.

| Дуудлага | Мөр | Query (товч) | Тэмдэглэл |
|---|---|---|---|
| 1 784 | 85 632 | `role_permissions ⋈ permissions` → `key` | хуудас тутамд ~2 удаа, тус бүр ~48 мөр |
| 3 295 | 3 295 | `users.organization_id where id=` | хуудас тутамд ~4 удаа |
| 2 296 | 2 296 | `user_roles ⋈ roles` (isSuperAdmin) | хуудас тутамд ~3 удаа; дараа нь `roles where id in` дахин |
| 808 | 4 848 | `notifications where user_id, org_id, is_read` → `id` | уншаагүй тоог мөр татаж тоолдог (COUNT биш) |
| 828 | 2 484 | `employee_badges ⋈ badge_definitions` | layout бүрт |
| 2 472 | 2 472 | `SELECT CURRENT_DATE::text` | хуудас тутамд ~3 удаа |
| 824 | — | org branding, must_change_password, announcements unread, overdue tasks, primary unit | layout-ийн query-ууд, хуудас бүрт 1 удаа |

Түүхий жагсаалт (top 15 total time): screenshot ажиллуулалтын дараах `pg_stat_statements`.

## 5. Screenshot
- `docs/improvement/screenshots/baseline/<light|dark>-<1440|390>/*.png` — **4 × 102 = 408 зураг**, бүгд HTTP 200 (`*.json` индекс). PNG-ууд git-д ороогүй (D-02).
- Хамрах хүрээ: 124 page route-оос 101 нэвтэрсэн + `/login`. 23 dynamic route (quiz, survey, crossword, wordsearch, 360, letters, requests, files, evaluations/[id]) seed өгөгдөлгүй тул алгассан → 1-р үе шатанд модулийн өгөгдөлтэй хамт.
- Тогтворжуулалт: client цаг `2026-11-05 10:00 +08:00`-д тогтоосон (server render нь бодит цагаар), animation/transition унтраасан, `<time>` ба avatar mask хийсэн.
- "dark" = апп доторх theme dark + OS light (бодит toggle тохиолдол).
- Redirect: `/`→`/dashboard`, `/organizations/new`→`/organizations` (org-admin), `/quiz/manage/live/new`→`/quiz/manage`.

## 6. Theme — баталгаажсан олдвор
Эмхэтгэсэн CSS (`.next/static/chunks/*.css`)-д `dark:` utility-ууд `@media (prefers-color-scheme:dark){…}` дотор орсон.
next-themes `attribute="class"` (`src/app/layout.tsx:23`) тул **апп доторх dark горим OS light үед 108 файлын 585 `dark:` class-д нөлөөлөхгүй**.
Token-д суурилсан өнгө (`bg-background`, `/10` opacity г.м.) зөв солигдоно. Засвар нь 5-р үе шатанд (`@custom-variant dark` — UI өөрчлөлт тул зөвшөөрлөөр).

## Давтах
```
npm run db:seed:test
node scripts/with-dev-env.mjs npm run build && node scripts/with-dev-env.mjs npx next start -p 3001
npx playwright test tests/e2e/baseline
```
`scripts/with-dev-env.mjs`: `.env`-ийн утгыг процессын орчинд оруулж ажиллуулах wrapper (production build `.env.production`-ийг давуу уншдаг тул заавал).

## 8-р үе шат (8a) — өмнө / дараа (2026-11-25)
Арга: master (`d632ec8`) ба `improve/phase-8-perf`-ийн production build-ийг **зэрэг** асааж (3002 / 3001, ижил dev DB), `perf.spec`-ийг ээлжлэн 2 удаа (master, branch, master, branch) ажиллуулсан — машины ачааллын нөлөөг тэнцүүлэх. Түүхий өгөгдөл: `phase8/perf-ab-*.json`, хураангуй `phase8/perf-ab-summary.txt`.

| Үзүүлэлт (17 хуудасны дундаж) | master | 8a |
|---|---|---|
| TTFB (мс) | 360 | 165 |
| LCP (мс) | 756 | 491 |
| Хуудас ачаалахад гарах request | 70 | 42 |

- `/dashboard` нэг харагдахад серверийн request 42 → 10 (sidebar viewport prefetch 36 байсан; `phase8/requests-dashboard*.txt`).
- Session lookup (perf ажиллуулалт): 877 → 426; хуудас тутмын DB query ~88–100 (`phase8/queries-after.json`; dev-д тус бүр < 0.1 мс).
- Bundle `.next/static/chunks`: 9.5 MB (0-р үе шат) → 7.2 MB (`xlsx` хасагдсан, 7-р үе шат). Том chunk-ууд (exceljs+jszip 912 KB, prosemirror 440 KB, recharts 396 KB) бүгд dynamic import — тухайн боломжийг ашиглах үед л ачаалагдана (PERF-003).
- Тэмдэглэл: нэг удаагийн хэмжилт хэлбэлзэлтэй (e2e-ийн дараа шууд хэмжихэд TTFB 3 с хүрсэн нь давтагдаагүй) — харьцуулалтыг зөвхөн зэрэгцээ A/B-гээр хийсэн.

## 8-р үе шат (8b) — өмнө / дараа (2026-11-27)
Арга: master (`047b0e1`) ба `improve/phase-8b-rls` (`a045919`)-ийн production build-ийг **зэрэг** асааж (3002 / 3001, ижил dev DB), `perf.spec`-ийг ээлжлэн 2 удаа. Dev DB-д 8b-ийн RLS + auth grant асаалттай тул master-ийг `DATABASE_URL_APP`-гүй (owner role, RLS-гүй) ажиллуулсан — master бага зэрэг давуу нөхцөлтэй. Түүхий өгөгдөл: `phase8b/perf-ab-*.json`, хураангуй `phase8b/perf-ab-summary.txt`.

| Үзүүлэлт (17 хуудасны дундаж) | master | 8b |
|---|---|---|
| TTFB, 2 давталтын дундаж (мс) | 176 | 227 |
| TTFB, 2-р (халсан) давталт (мс) | 83 | 72 |
| LCP, 2-р давталт (мс) | 333 | 287 |
| ХН-ийн 5 хуудас TTFB, 2-р давталт (мс) | 92 | 75 |
| Хүсэлт | 42 | 42 |

- 1-р давталтын өсөлт нь хүйтэн эхлэлийн хэлбэлзэл: 8b-д хөндөгдөөгүй `/units` (198 / 1512 → 70 / 71), master талд `/users` 711 — 2-р давталтад хоёр тал тэнцүү.
- Дүгнэлт: `withOrg`-ийн нэмэлт round-trip (BEGIN / set_config / COMMIT) хэмжигдэхүйц удаашрал өгөөгүй; `hr-dashboard`-ийн 25 query нэг транзакцад багцлагдсан.

## 9-р үе шат (9b) — axe (2026-12-02)
`A11Y_SUFFIX=-after9b` (`audit/a11y-*-after9b.json`), 77 хуудас. 9a-ийн дараах (`after92b`)-тай харьцуулбал:

| Дүрэм | 9a-ийн дараа (light / dark) | 9b-ийн дараа (light / dark) |
|---|---|---|
| color-contrast — хуудас | 21 / 17 | 19 / 14 |
| color-contrast — зангилаа | 86 / 41 | 70 / 36 |
| Бусад дүрэм (label, select-name, button-name, aria-*, …) | 0 | 0 |

- Буурсан шалтгаан: гар modal → `ModalFrame` (нэг загварын токен), `FieldShell`. Үлдсэн нь 9a-д тэмдэглэсэн `--destructive` текст ба `chart-6/7` жижиг текст.
- Mobile: шинэ guard `mobile-overflow.spec.ts` — 390px-д хэвтээ гүйлгэлттэй хуудас 4 → 0.
