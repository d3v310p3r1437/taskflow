# UI_REPORT — 5-р үе шат (Dark/light горим ба UI)

Branch `improve/phase-5-theme`. Төлөвлөгөө ба зураглал: `THEME_TOKENS.md` (хэрэглэгч баталсан 2026-11-19, D-31…D-33 = (а)).

## Тоогоор
| Хэмжүүр | Өмнө | Дараа |
|---|---|---|
| Шууд өнгө (palette + white/black + hex), allowlist-ээс гадуур | 2 203 / 204 файл | **61 / 19 файл** (зураг дээрх текст, хэрэглэгчийн сонгосон өнгө, өнгө сонгогчийн preset) |
| `dark:` OS-оор ажилладаг класс (PLAT-006) | 571 | 0 — `.dark` class-аар |
| `useTheme`+`mounted` өнгөний салаатай график | 27 | 0 |
| Төлөвийн token | 4 (нэг өнгө) | 4 төлөв × 4 (fill, foreground, subtle, emphasis) + chart-1…8 + overlay |
| Brand dark хувилбар | байхгүй | сервер тооцно, хоёр горимд ≥4.5:1 |

## Хамгаалалт (тест)
- `tests/unit/theme-contrast.test.ts` — token хос бүр хоёр горимд (emphasis/fill текст ≥4.5:1, chart ≥3:1), хэвлэх блок `:root`-тэй синк.
- `tests/unit/theme-brand.test.ts` — цагаан/хар/шар/navy… 9 brand хоёр горимд ≥4.5:1.
- `tests/unit/theme-guard.test.ts` + `theme-baseline.json` — файл бүрийн шууд өнгөний тоо зөвхөн буурна.
- `tests/e2e/guard/visual.spec.ts` — 14 хуудас × light/dark × 1440/390 (+ login) snapshot шинэчлэгдсэн.

## Хуудсын өмнө/дараа (visual snapshot-оос)
Өмнөх зургууд: `git show 2f4955b:tests/e2e/guard/visual.spec.ts-snapshots/<нэр>` болон 0.8-ын baseline (`screenshots/baseline/`).

| Хуудас | Light | Dark |
|---|---|---|
| Бүх хуудас | Төлөвийн өнгө нэгдсэн (emerald+green → success г.м., D-33), badge текст арай бараан (≥4.5:1) | **Гол засвар:** апп «Бараан», OS «Цайвар» үед өмнө нь badge/icon/callout цайвар (light) өнгөөр гардаг байсан — одоо бараан тайз дээрх өнгө |
| /hr | Чөлөөтэй ажилтны албан тушаалын доор «Төрөл · огноо хүртэл» (HR-008) | Badge «Идэвхтэй/Чөлөөтэй» бараан subtle; «Орлогч» шар emphasis |
| /dashboard | Metric icon ангиллын өнгө (chart-*) | Icon өмнө нь бараан дээр бараан (blue-600) — одоо цайвар chart өнгө |
| Графикууд (HR, үнэлгээ, хурал, тест, хүсэлт, KPI/OKR, өдрийн мэдээ) | Өнгө ижил төстэй, дараалсан шатлал (нас, боловсрол) opacity-оор хадгалагдсан | Эхний render-т цайвар өнгө анивчихгүй; tooltip/тэнхлэг token-оор |
| Modal (43) | `bg-overlay` (.45) | `bg-overlay` (.65) |
| Brand (Org A) | Бараан brand өөрчлөгдөхгүй; цайвар brand (шар г.м.) ≥4.5:1 хүртэл бараан | Бараан brand (navy г.м.) ≥4.5:1 хүртэл цайвар — холбоос/идэвхтэй цэс уншигдана |

## Засагдсан олдвор
- **PLAT-006 (Дунд)** — `@custom-variant dark (&:where(.dark, .dark *))`.
- **CHAT-002 (Дунд)** — upload нь 3-р үе шатанд (`uploadViaRoute`, throw хийдэггүй) засагдсан байсан; үлдсэн: `sendMessage` throw хийвэл MiniChat-ын input гацаж текст алга болдог → `.catch` → текст сэргээнэ (хоёр чат).
- **HR-008 (Дунд)** — ажилтны жагсаалт, хүүхдийн бүртгэлд идэвхтэй урт чөлөөний төрөл + дуусах огноо (`src/lib/hr/active-leave*.ts`).

## Үлдсэн / хойшилсон
- D-31 (б): гараар хийсэн 43 modal-ыг shadcn `Dialog` руу (Escape/focus trap) → 9-р үе шат.
- Ангиллын (chart-*) өнгө жижиг текстэд ≥3:1 л баталгаатай; badge-д foreground текст + chart ring ашигласан.
- Имэйл: систем имэйлгүй — хамаарахгүй.
- Хэвлэх: апп-д тусгай хэвлэх хуудас байхгүй; dark горимоос хэвлэхэд light token-оор (`@media print`).

## Давхар шалгалт
Доор нэмэгдэнэ (PLAN §6).
