# 9-р үе шат — Бусад UX (төлөвлөгөө)

Огноо: 2026-11-27. Branch: `improve/phase-9-ux` (master `aedbdcf`-аас).
Эх сурвалж: PLAN.md §9, D-25 (CSP), D-31 (б) (modal → Dialog), AUDIT_REPORT «UI/UX ба хүртээмж» (UI-003, UI-004), USER_SUGGESTIONS (U-03, U-06, U-09, U-12, U-15 — «9»), UI_REPORT «Үлдсэн», 5-р үе шатны Бага үлдэгдэл.

Зарчим: хэрэглэгчид харагдах өөрчлөлт бүрийг visual snapshot-оор (14 хуудас × light/dark × 1440/390) өмнө/дараа харуулна; axe-ийн хэмжилтийг эхэнд ба төгсгөлд; шинэ хамаарал (dependency) нэмэхгүй (шаардлагатай бол асууна).

## 1. Одоогийн байдал (кодоос, 2026-11-27)
- **CSP:** `src/lib/security/headers.ts` — мөрдөх (enforced) хэсэгт зөвхөн `frame-ancestors / base-uri / form-action`; нөөцийн бүрэн бодлого `Content-Security-Policy-Report-Only` (`script-src 'self' 'unsafe-inline'`). Report-Only 2026-11-19-нөөс production-д байгаа ч **зөрчлийг цуглуулах endpoint байхгүй** — зөвхөн хэрэглэгчийн browser console-д харагдана, тиймээс «1–2 долоо хоног ажиглах» нь бодитоор хийгдээгүй.
- **Хүртээмж:** axe-ийн суурь хэмжилт 1-р үе шатных (5-р үе шатны theme ажлаас өмнө): color-contrast 99 хуудас, label-content-name-mismatch 99, select-name 22 (critical), label 21 (critical), button-name 11 (critical), aria-input-field-name 4, scrollable-region-focusable 2, link-name 1. Одоогийн тоо тодорхойгүй → 9.0-д дахин хэмжинэ. Скрипт бэлэн: `tests/e2e/audit/a11y.spec.ts`.
- **Modal:** гараар хийсэн modal **28** файлд (Escape / focus trap / `aria-modal` тууштай бус); shadcn `Dialog` 19 файлд ашиглагддаг.
- **Хуудасны төлөв:** 101 хуудас — `loading.tsx` **2**, `error.tsx` **1**, `not-found.tsx` **0**. Алдаа гарвал Next-ийн анхдагч (англи) дэлгэц харагдана.
- **Responsive:** `DataTable` mobile карт горим (`renderMobileCard`) 6 файлд (пилот: EmployeesTable); бусад хүснэгт 390px-д хэвтээ гүйлгэнэ.
- **Хэрэглэгчийн санал (9-д оноосон):** U-03 (хүүхдийн овог автоматаар), U-06 (томилгооны нэгж/албан тушаалыг хайлттай сонгох — `UnitCombobox` 4 газар байгаа), U-09 (албан тушаалын төрөл + хүний тоо), U-12 (мэдэгдлийн цэг дээр hover → уншсан), U-15 (wordsearch давхацсан үсгийн өнгө).
- **5-р үе шатны Бага:** `text-chart-6/7` жижиг текстэд light-д 3.0–3.6:1; TopPerformersTable мөнгөн rank-ийн бүдэг ring.

## 2. Шийдвэрүүд (D-47 (а), D-48 (а), D-49 (б), D-50 (а) — хэрэглэгч баталсан 2026-11-27)

### D-47 — Strict CSP (D-25 (б)) хэрхэн нэвтрүүлэх
| | (а) Nonce + `strict-dynamic`, эхлээд Report-Only + зөрчлийн endpoint | (б) Одоогийн бодлогыг шууд мөрдүүлэх, nonce-ийг дараа | (в) Хэвээр |
|---|---|---|---|
| Агуулга | proxy (`src/proxy.ts`) хүсэлт бүрт nonce → `script-src 'self' 'nonce-…' 'strict-dynamic'`; `style-src`-д `'unsafe-inline'` үлдэнэ (Radix/Tailwind inline style); `report-uri /api/csp-report` (JSON log, rate limit) | `'unsafe-inline'`-тэй бодлогыг enforced болгох | — |
| XSS хамгаалалт | inline script ажиллахгүй болно (бодит хамгаалалт) | бага (unsafe-inline хэвээр) | — |
| Эрсдэл | next-themes / RSC inline script nonce авч байгааг шалгах; бүх хуудас динамик (одоо ч бараг бүгд ƒ) | бага | — |

**Санал: (а)** — production-д 1 долоо хоног Report-Only (зөрчил логт харагдана), 0 бол enforced. Ажиглалтын хугацаа 9-р үе шатны PR-ийн дараа явагдана.

### D-48 — 28 modal → shadcn `Dialog` (D-31 (б))
(а) бүгдийг энэ үе шатанд, нэг загвараар (`Dialog` + `ConfirmDialog`), visual snapshot-оор шалгаж; (б) зөвхөн форм агуулсан modal-ууд, бусад нь дараа; (в) хэвээр.
**Санал: (а)** — Escape, focus trap, screen reader нэр бүх modal-д нэг мөр; ажил механик.

### D-49 — Responsive хүснэгт
(а) `DataTable`-ийг ашигладаг бүх жагсаалтад mobile карт (EmployeesTable-ийн загвар), DataTable биш гар хүснэгтийг 390px-д хэвтээ гүйлгэх + наалттай эхний багана; (б) зөвхөн өдөр тутмын хуудсууд (даалгавар, амралт, мэдэгдэл, ажилтан, хүсэлт); (в) хэвээр.
**Санал: (б)** — гар утсаар ашигладаг хуудсанд үр өгөөж ихтэй; бусдыг 9.0-ийн хэмжилтээр нэмэх эсэхийг шийднэ.

### D-50 — Хэрэглэгчийн санал U-03, U-06, U-09, U-12, U-15
(а) таваланг энэ үе шатанд; (б) U-06 ба U-12 (өдөр тутмын) л, бусад нь ROADMAP; (в) бүгд ROADMAP.
**Санал: (а)** — бүгд жижиг, UX, схем өөрчлөхгүй (U-09 нь тоолох query л).

## 3. Багцууд

### 9.0 — Суурь хэмжилт (зөвшөөрөлгүй)
- axe (light/dark, 101 хуудас) → `audit/a11y-*-before9.json`; дүрэм бүрийн хуудас/зангилааны тоо.
- Visual snapshot-ын одоогийн төлөв (`visual.spec.ts`) ногоон эсэх.
- Жагсаалт: гараар хийсэн 28 modal, `DataTable`/гар хүснэгтүүд, form-ууд (`FormField` + zod inline алдаа ашигладаг эсэх), англи хэл дээр үлдсэн хэрэглэгчид харагдах текст (статик скан).

### 9.1 — Strict CSP (D-47) — **зөвшөөрөл (D-47)**
- `src/proxy.ts`: nonce (crypto 128 bit) → `x-nonce` header + CSP header; `src/app/layout.tsx` nonce-ийг next-themes `<script>`-д; `headers.ts`-ийн статик Report-Only-г proxy-ийн динамик бодлогоор солих.
- `/api/csp-report` (POST, JSON log, IP тутамд rate limit, хэмжээ хязгаар).
- Тест: unit (бодлогын текст, nonce давтагдахгүй), e2e — бүх хуудсанд CSP зөрчил 0 (`securitypolicyviolation` event-ийг Playwright-аар барих).

### 9.2 — Хүртээмж (UI-003, UI-004, axe) — зөвшөөрөлгүй
- UI-003: мэдэгдлийн хонхны нэр `Мэдэгдэл, уншаагүй N`.
- UI-004: нэргүй `select` / label-гүй `input` / нэргүй товч (огнооны шүүлтүүр, icon товч) → `aria-label` / `<Label htmlFor>`; label-content-name-mismatch; scrollable-region-focusable (`tabIndex=0`); link-name.
- Тодосгол: 9.0-д үлдсэн color-contrast; `text-chart-6/7` жижиг текст, TopPerformers ring.
- Хамгаалалт: `tests/e2e/guard/a11y.spec.ts` — 10–15 гол хуудсанд axe critical/serious **0** (guard e2e-д, CI-д).

### 9.3 — Modal → Dialog (D-48)
28 файл; нийтлэг `Dialog` загвар (гарчиг, тайлбар, footer товч, Escape, focus буцах); устгах/батлах нь `ConfirmDialog`. Visual snapshot + e2e урсгалууд (амралт, бүртгэлийн хүсэлт г.м. modal ашигладаг).

### 9.4 — Хуудасны төлөв (loading / empty / error)
- Бүлэг тус бүрд (`(app)/(guarded)/…` модуль) `loading.tsx` (`LoadingSkeleton`), `error.tsx` (Монгол хэлтэй, «Дахин оролдох» + лог), `not-found.tsx` (апп + модулийн).
- Хоосон жагсаалтад `EmptyState` тууштай; toast-гүй үйлдлүүдийг (9.0-ийн скан) нөхөх.

### 9.5 — Form validation
9.0-ийн скан: `FormField` + zod inline алдаагүй форм → нэгдсэн загвар (CLAUDE.md «Validation conventions»); сервер `fieldErrors` → `setError`.

### 9.6 — Responsive (D-49)
Сонгосон хүснэгтүүдэд `renderMobileCard`; 390px visual snapshot; гар хүснэгтэд хэвтээ гүйлгэх + эхний багана наалттай.

### 9.7 — Хэрэглэгчийн санал (D-50)
U-03, U-06 (`UnitCombobox` + албан тушаалын хайлттай сонгогч томилгооны modal-д), U-09, U-12 (hover 600 мс → уншсан, гараар focus-д ч), U-15.

### 9.8 — Локализаци
Хэрэглэгчид харагдах англи текст (статик скан: JSX текст, `placeholder`, `aria-label`, toast, Zod мессеж) → Монгол; огноо/тоо `src/lib/utils/format.ts`-ээр.

### 9.9 — Хаалт
axe өмнө/дараа (`BASELINE_METRICS.md`), visual snapshot шинэчлэлт (өөрчлөлт бүр зориуд), давхар шалгалт (code-reviewer), FINDING_STATUS (UI-003/004), USER_SUGGESTIONS төлөв, `PR_phase-9.md`, DEPLOYMENT «9» (CSP Report-Only → 1 долоо хоног → enforced).

## 4. Ажлын хэмжээ (санал болгосон сонголтоор)
9.0 ½ өдөр · 9.1 1 · 9.2 1 · 9.3 1–1½ · 9.4 ½–1 · 9.5 ½–1 · 9.6 ½–1 · 9.7 1 · 9.8 ½ · 9.9 ½. Нийт ≈ 7–9 өдөр → PR-ийг 2 хуваахыг санал болгож байна: **9a** (9.0–9.2 CSP + a11y + 9.8), **9b** (9.3–9.7 modal, төлөв, form, responsive, санал).

## 5. Production-д үлдсэн (8b-ээс, сануулга)
A1 (1–2 өдрийн дараа image/cache prune), A5 (DB-ийн 3 эвдэрсэн файлын линк), OPS-006 (backup гадаад хуулбар) — `PRODUCTION_ROLLOUT_8b.md`.

## 6. 9.0-ийн үр дүн (2026-11-27)
**axe** (`audit/a11y-*-before9.json`, 77 хуудас — 6-р үе шатанд нэгдсэн; алдаа 0). Хуудас / зангилаа, light (dark бараг ижил):

| Дүрэм | Нөлөө | 1-р үе шат | Одоо | Гол эх үүсвэр (давтагдах target) |
|---|---|---|---|---|
| color-contrast | serious | 99 / 495 | 75 / 527 (dark 489) | **sidebar бүлгийн гарчиг** `text-muted-foreground/50` — 288 зангилаа (UI-001 засагдаагүй байсан); мэдэгдлийн тоон badge `.-right-1` 33; brand идэвхтэй цэс `.bg-primary/10` 29 (UI-002) |
| label-content-name-mismatch | serious | 99 / 99 | 76 / 76 | мэдэгдлийн хонх `aria-label="Мэдэгдэл"` (UI-003) — бүх хуудас |
| label | critical | 21 / 42 | 15 / 31 | огнооны `input[type=date/datetime-local]`, `#isForeign`, тоон input |
| select-name | critical | 22 / 35 | 16 / 25 | шүүлтүүрийн `select` |
| button-name | critical | 11 / 24 | 7 / 14 | combobox цэвэрлэх/нээх icon товч, нууц үг харах |
| aria-input-field-name | serious | 4 / 5 | 4 / 5 | tiptap editor |
| scrollable-region-focusable | serious | 2 / 2 | 1 / 1 | — |
| link-name | serious | 1 / 1 | 1 / 1 | — |

→ 3 нийтлэг компонент (sidebar, мэдэгдлийн хонх, brand цэс) засахад color-contrast ба label-content-name-mismatch-ийн ихэнх арилна.

**Статик скан:** гараар modal (`fixed inset-0`, Dialog/Sheet-гүй) 40 файл — primitive, лайв тестийн бүтэн дэлгэц, медиа viewer зэрэг modal биш нь 9.3-т ангилна; `react-hook-form` 16 файл бүгд `FormField`-тэй, RHF-гүй `useState` форм 23 (9.5); DataTable 5, гар `<table>` 46 файл (9.6); англи текст 3 (`aria-label="breadcrumb"`, `title="Emoji"` ×2) + Next-ийн анхдагч алдаа/404 (9.4).
