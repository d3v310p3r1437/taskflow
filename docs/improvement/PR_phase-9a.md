# Сайжруулалтын 9a үе шат — strict CSP (nonce), хүртээмж

Branch `improve/phase-9-ux` → `master`. Төлөвлөгөө `PHASE9_PLAN.md`; шийдвэр D-47…D-50 (хэрэглэгч баталсан 2026-11-27). Schema өөрчлөлтгүй. 9b (modal → Dialog, хуудасны төлөв, form, responsive, хэрэглэгчийн санал) — тусдаа PR.

## Юу өөрчлөгдсөн
**9.0 — хэмжилт:** axe (77 хуудас, light/dark) + статик скан (`PHASE9_PLAN.md` §6, `audit/a11y-*-before9.json`).

**9.1 — strict CSP (D-25 (б) / D-47 (а))**
- `src/proxy.ts`: хүсэлт бүрт 128-bit nonce; `script-src 'self' 'nonce-…' 'strict-dynamic'` — `unsafe-inline` / `unsafe-eval`-гүй (style-src-д `unsafe-inline` хэвээр — Radix/Tailwind/brand inline style). Бодлого хүсэлтийн header-т (Next өөрийн inline script-д nonce тавьдаг) ба хариуд.
- Root layout `x-nonce` → next-themes; бүх хуудас динамик (prerender хийгдсэн nonce-гүй хуудас 0).
- Анхдагч **Report-Only**; `CSP_MODE=enforce` бол мөрдөнө.
- `/api/csp-report` — нээлттэй, 16 KB, IP тутамд 30/мин, зөвхөн директив / blocked origin / хуудасны зам (query string-гүй) → `csp.violation` JSON лог.
- Олдвор: Zod v4 JIT-ийн `Function("")` probe CSP зөрчил өгдөг → клиент дээр `jitless` (`src/instrumentation-client.ts`).

**9.2 — хүртээмж (UI-001, UI-003, UI-004)**
- `FormField` нь `<label htmlFor>` гаргадаг ч control-д `id` өгдөггүй байсан → бүх RHF форм шошгогүй; одоо `id` + `aria-invalid` + `aria-describedby`, алдаа `role="alert"`.
- Нийтлэг компонент: sidebar бүлгийн гарчиг (`/50` тунгалаг — UI-001 нээлттэй байсан), уншаагүй badge (`danger` token), хонхны нэрэнд уншаагүйн тоо (UI-003), brand текст өөрийн tint дээр → foreground (17 файл), тунгалаг muted текст `/50–/80` (32 файл), tab-ийн текст.
- ~25 файлд шүүлтүүр / огноо / select / icon товчны нэр; tiptap editor `role=textbox` + нэр; буцах холбоос; гүйлгэх хүснэгт гараар хүрэх.
- Локализаци: үлдсэн 3 англи текст.

## Хэмжилт (axe, 77 хуудас)
| Дүрэм | Өмнө | Дараа (light / dark) |
|---|---|---|
| color-contrast (зангилаа) | 527 / 489 | 86 / 41 |
| label · select-name · button-name | 31 · 25 · 14 | 0 · 0 · 0 |
| label-content-name-mismatch | 76 | 0 |
| editor · link · scrollable | 7 | 0 |

## Шалгалт
- Unit: `csp`, `csp-report`, `headers`; guard e2e шинэ: `a11y.spec.ts` (20 хуудас × 2 горим — нэр/шошгоны зөрчил 0, contrast `a11y-baseline.json`-аас өсөхгүй), `csp.spec.ts` (nonce давтагдахгүй, server HTML-ийн бүх script nonce-тэй, 16 хуудас × 2 горимд зөрчил 0, endpoint).
- Бүтэн guard e2e **`CSP_MODE=enforce`** горимд 77/77; Report-Only-д `verify --e2e` 77/77.

## Production (DEPLOYMENT.md «9a»)
Зөвхөн код → build + up. 1 долоо хоног `grep csp.violation` → 0 бол `CSP_MODE=enforce` (build-гүй).

## Үлдсэн
- `--destructive` token текстэд light-д ~3.9:1 (352 газар; товчны дэвсгэрт ч хэрэглэгддэг) — тусдаа token шийдвэр; `chart-6/7` жижиг текст.
- Давхар шалгалт (code-reviewer) — 9.9-д (9b-тэй хамт).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
