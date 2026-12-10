# THEME_TOKENS — 5-р үе шат (Dark/light горим ба UI)

Branch: `improve/phase-5-theme` (master `2f4955b`-аас). Нотолгоо: `node docs/improvement/tools/theme-scan.mjs --json docs/improvement/phase5/theme-scan.json` (2026-11-19).

> **Энэ баримтыг батлах хүртэл код өөрчлөхгүй** (PLAN §5.1). Батлагдсаны дараа §4-ийн зураглалаар солих нь зөвшөөрөлгүй (PLAN §4).

## 1. Одоогийн байдал

### 1.1 Token-ууд (`src/app/globals.css`)
| Бүлэг | Token | Тайлбар |
|---|---|---|
| Суурь | `background, foreground, card(-foreground), popover(-foreground), muted(-foreground), secondary(-foreground), border, input, ring` | light/dark хоёуланд. Сайн. |
| Үйлдэл | `primary(-foreground)`, `accent(-foreground)`, `destructive(-foreground)` | `primary`-г байгууллагын brand дарна (§5). |
| Төлөв | `success, warning, star, overdue` | Зөвхөн нэг өнгө — зөөлөн дэвсгэр, текстийн хувилбар, дээрх текст (`-foreground`) байхгүй. `info` байхгүй. |
| Бусад | `badge-bronze/silver/gold/diamond`, `shadow-*`, `radius` | |
| Байхгүй | `info`, график/ангиллын өнгө (`chart-*`), modal-ын `overlay` | |

### 1.2 Шууд бичигдсэн өнгө (212 файл)
| Төрөл | Тоо | Голлох газар |
|---|---|---|
| Tailwind palette класс | **1 717** (dark: хос 583) | warning 681, success 411, danger 235, category (violet/purple/pink) 171, info (blue/sky/indigo) 150, neutral (slate/gray) 69 |
| Hex (`"#…"`) | 498, 41 файл | recharts график 27 файл (+ `resolvedTheme` салаа), `CertificateButton` (canvas), хуанли, OKR тайлан |
| `white/black` | ~190 | `text-white` 68 (өнгөт дэвсгэр дээр), `bg-black/50·40·80` 46 (modal overlay), `bg-white/10·20` (live quiz-ийн бараан тайз) |
| dark: хосгүй, туйлын өнгө (50–200 / 700–950) | 21 мөр | dark горимд цайвар хайрцаг/бараан текст гэж харагдах эрсдэлтэй |

### 1.3 Бүтцийн олдвор
- **PLAT-006 (Дунд):** `@custom-variant dark` байхгүй → 571 `dark:` класс OS-ийн `prefers-color-scheme`-ээр идэвхждэг. Апп-д «Цайвар» сонгосон ч OS бараан бол бараан класс асна (эсрэгээр ч). Засвар: `@custom-variant dark (&:where(.dark, .dark *));`.
- **Brand:** код `--primary`-г дардаг (`(app)/layout.tsx:139`), CLAUDE.md «accent» гэдэг. Dark горимд тусгай хувилбар байхгүй — бараан brand (жишээ нь navy) `text-primary` холбоос/идэвхтэй цэс бараан дэвсгэр дээр уншигдахгүй болно. `--ring` brand-ийг дагадаггүй. `src/lib/get-brand-color.ts` ашиглагдаагүй (`sessions.organizationId` хэзээ ч бөглөгддөггүй).
- **График:** 27 файл тус бүр `useTheme` + `mounted` + hex салаатай → эхний render-т цайвар өнгө харагдаад солигдоно (flash), өнгө файл бүрт өөр.
- **Modal:** 43 файл гараар хийсэн `fixed inset-0` overlay (shadcn `Dialog` биш) — Escape/focus trap тууштай биш.
- **Хэвлэх:** `globals.css` `@media print` бий (aside/header нууж, цагаан дэвсгэр). `dark:` palette класс хэвлэхэд бараан хэвээр гарч болно.
- **Имэйл:** систем имэйл илгээдэггүй — алгасна.
- **Hydration:** `next-themes` + `suppressHydrationWarning` зөв; flash зөвхөн график ба `mounted`-аас хамаарсан хэсгүүдэд.

## 2. Шинэ token-ууд (санал)

Төлөв бүрт 4 token — нэг эх сурвалж, хоёр горим:

| Token | Хэрэглээ | Шаардлага |
|---|---|---|
| `--{s}` | дүүргэлт, icon, progress, dot | дэвсгэртэй ≥3:1 |
| `--{s}-foreground` | `--{s}` дүүргэлт дээрх текст | ≥4.5:1 |
| `--{s}-subtle` | зөөлөн дэвсгэр (badge, callout, metric icon хайрцаг) | |
| `--{s}-emphasis` | өнгөт текст (badge текст, «+5%», анхааруулгын бичиг) | `background`, `card`, `{s}-subtle` гурвуулантай ≥4.5:1 |

`{s}` = `success`, `warning`, `info` (шинэ), `danger` (шинэ — `destructive`-ийн зөөлөн/текст хувилбар; `destructive` товчинд хэвээр). **RM-19:** улаан ТЕКСТ үргэлж `text-danger-emphasis` — `text-destructive` хориотой (`theme-guard` тест); `destructive` нь зөвхөн товчны дэвсгэр (`destructive-foreground` ≥4.5:1, дэвсгэр дээр ≥3:1 — `theme-contrast`). `overdue` → `danger`-ийн alias болгож хадгална. `star` хэвээр.

Нэмэлт:
- `--chart-1 … --chart-8` — график ба ангиллын өнгө (violet/pink/indigo/teal…), dark-д 10–15% цайвар. Ангиллын хайрцаг: `bg-chart-N/12 text-chart-N` (icon/том тоо; жижиг текстэд биш).
- `--overlay` — modal-ын арын бүрхэвч (light `0 0% 0% / .45`, dark `0 0% 0% / .65`).
- `--brand-light`, `--brand-dark` — §5.

Утгыг хэрэгжүүлэх үед скриптээр тодосголыг шалгаж (`tests/unit/theme-contrast.test.ts`, WCAG томьёо) ойролцоогоор: light `emphasis` ≈ Tailwind 800, `subtle` ≈ 100; dark `emphasis` ≈ 300, `subtle` ≈ 950/60 — өнөөгийн `StatusBadge`-ийн харагдацтай ойр байна.

## 3. Хасах зүйл (allowlist — шууд өнгө зөвшөөрнө)
- `CertificateButton.tsx` (canvas/PDF гэрчилгээ — хэвлэх тогтмол өнгө).
- Brand/цолны өнгө сонгогч ба preset-ийн жагсаалт (өгөгдөл, хэрэглэгчийн сонголт).
- Emoji өгөгдөл.
- Live quiz «тайз» (`LobbyView`, `QuestionResultView`, `FinishedView`, `MediaViewer`) — хоёр горимд ижил бараан тайз, `white/*` зориуд. Тайзын дэвсгэрийг `--stage` token болгоно.

## 4. Зураглал (батлагдсаны дараа механикаар солино)

| Одоо (хос бүхэлдээ) | Шинэ |
|---|---|
| `text-{green,emerald}-600/700` (+ `dark:text-*-300/400`) | `text-success-emphasis` |
| `bg-{green,emerald}-50/100/200` (+ `dark:bg-*-900/950[/x]`) | `bg-success-subtle` |
| `border-{green,emerald}-200/300` (+ `dark:border-*-700/800`) | `border-success/30` |
| `bg-{green,emerald}-500/600` + `text-white` | `bg-success text-success-foreground` |
| icon/dot `text|bg-{green,emerald}-400/500/600` | `text-success` / `bg-success` |
| `amber/orange/yellow` (дээрхтэй ижил) | `warning-*` |
| `yellow-400/500` од, «онцлох» | `text-star` / `fill-star` |
| `red/rose` (ижил) | `danger-*`; хугацаа хэтэрсэн → `text-danger-emphasis` |
| `blue/sky/cyan/indigo` (ижил) | `info-*` |
| `violet/purple/fuchsia/pink/teal` ангиллын өнгө | `chart-N` (модуль бүрт ижил дугаар) |
| `slate/gray/zinc` | `muted`, `muted-foreground`, `foreground`, `border` |
| `bg-black/40·50·80` | `bg-overlay` |
| `text-white` өнгөт дүүргэлт дээр | тухайн `*-foreground` |
| recharts hex + `resolvedTheme` | `"hsl(var(--chart-N))"`, тэнхлэг `hsl(var(--muted-foreground))`, сүлжээ `hsl(var(--border))`, tooltip `--popover` — `useTheme`/`mounted` хасна (flash алга) |
| `StatusBadge` variant | success/warning/danger/info → шинэ token; purple/pink/blue/orange → `chart-*` (API хэвээр) |

Регрессээс хамгаалах: `theme-scan` тоог `docs/improvement/phase5/theme-baseline.json`-д хадгалж, vitest-ээр **зөвхөн буурахыг** шаардана (eslint-suppressions-тэй ижил санаа). Allowlist-ийн файлууд тоонд орохгүй.

## 5. Brand-ийн тодосголын дүрэм
1. Сервер (`get-org-branding.ts`) brand hex-ээс хоёр хувилбар тооцно: `brand-light` (цайвар дэвсгэрт `background`-тай ≥4.5:1 хүртэл L-ийг бууруулна), `brand-dark` (бараан `background`-тай ≥4.5:1 хүртэл L-ийг өсгөнө). Hue/saturation хадгална. Тус бүрийн `-foreground`-ийг (цагаан эсвэл бараан) тодосголоор сонгоно.
2. Layout `--brand-light*`, `--brand-dark*`-ийг тарааж, CSS: `:root [data-brand] { --primary: var(--brand-light) }`, `.dark [data-brand] { --primary: var(--brand-dark) }`; `--ring` ч дагана.
3. Brand зөвхөн `primary/ring`-д (товч, идэвхтэй цэс, progress, холбоос); `background/card/border/muted` системийнх хэвээр.
4. Тест: unit — цагаан/шар/navy/хар brand дээр хоёр горимд ≥4.5:1.
5. `get-brand-color.ts` (ашиглагдаагүй) устгана.

## 6. Ажлын дараалал (батлагдсаны дараа)
| # | Алхам | Visual |
|---|---|---|
| 5.1 | Суурь: `@custom-variant dark` (PLAT-006), шинэ token-ууд, contrast тест, theme-scan baseline тест | бүх snapshot шинэчлэгдэнэ (PLAT-006 нь OS≠апп тохиолдлыг засна) |
| 5.2 | Shared: `StatusBadge`, `MetricCard`, `ConfirmDialog`, `EmptyState`, `DataTable` | |
| 5.3 | Brand (§5) | |
| 5.4 | График 27 файл | |
| 5.5–5.10 | Модулиар: HR → үнэлгээ/KPI/OKR/360/цол → тест/тоглоом/судалгаа → хуваарь/амралт → даалгавар/хурал/хүсэлт/захидал → харилцаа/бусад | модуль бүрийн дараа |
| 5.11 | Modal overlay token (+ D-31), хэвлэх (`print:` дээр palette-ийг саармаг болгох), 21 хосгүй мөр | |
| 5.12 | Хойшилсон Д: CHAT-002 (их хэмжээний хавсралт UI гацах), HR-008 (чөлөөний төрөл/хугацаа баганад) | |
| 5.13 | `UI_REPORT.md`: хуудас бүрийн өмнө/дараа (baseline 408 screenshot-тай), subagent хоёр горимд шалгана | |

Засвар бүрийн дараа: `npm run verify`, `visual.spec.ts` — санаатай өөрчлөлтийг нүдээр шалгаж snapshot шинэчлэх, санамсаргүйг буцаах.

## 7. Шийдвэр шаардсан асуулт (DECISIONS.md D-31…D-33)
- **D-31 Modal:** 43 гараар хийсэн modal-ыг (а) зөвхөн token (`bg-overlay`, `bg-card`) — 5-р үе шатанд, эсвэл (б) shadcn `Dialog` руу шилжүүлж Escape/focus trap/screen reader засах — 9-р үе шатанд. **Зөвлөмж: а одоо, б 9-р үе шатанд** (харагдац биш, зан төлөвийн өөрчлөлт).
- **D-32 Brand-ийн хүрээ:** CLAUDE.md «accent» гэсэн ч код `primary`-г дардаг. **Зөвлөмж: `primary` хэвээр** (товч/цэс аль хэдийн brand-тай, хэрэглэгч дассан), CLAUDE.md-г засна.
- **D-33 Өнгөний нэгдмэл байдал:** солиход ижил утгатай өнгө нэгдэж зарим газар бага зэрэг өөрчлөгдөнө (жишээ: emerald ба green → нэг `success`, metric card-ын violet → `chart-3`). **Зөвлөмж: зөвшөөрөх** — нэг утга = нэг өнгө.
