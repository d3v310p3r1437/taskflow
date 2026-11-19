# Сайжруулалтын 5-р үе шат — Dark/light горим ба UI

Branch `improve/phase-5-theme` → `master`. Төлөвлөгөө `THEME_TOKENS.md` (баталсан 2026-11-19, D-31…D-33 = (а)), тайлан `UI_REPORT.md`.

## Юу өөрчлөгдсөн
- **PLAT-006:** `dark:` нь OS-ийн биш, апп-ын `.dark` class-ийг дагана (`@custom-variant dark`). Апп «Бараан», OS «Цайвар» үед цайвар badge/icon гардаг байсан алдаа засагдсан.
- **Token:** success/warning/danger/info тус бүрт fill, `-foreground`, `-subtle`, `-emphasis`; `chart-1…8`; `overlay`. Утгууд тестээр хоёр горимд ≥4.5:1 (текст) / ≥3:1 (график), chart ↔ status давхцахгүй.
- **Шууд өнгө 2 203 → 61** (codemod `docs/improvement/tools/theme-codemod.mjs`, 146 файл; үлдсэн нь зураг дээрх текст, хэрэглэгчийн сонгосон өнгө, preset). `theme-guard` тест тоог зөвхөн буурахыг зөвшөөрнө.
- **Brand:** сервер brand-ийн цайвар/бараан хувилбарыг тооцож (`src/lib/theme/brand.ts`) `[data-brand]` → primary/ring. Бараан brand dark-д, цайвар brand light-д уншигдана. Хэвлэхэд light хувилбар.
- **График 27 файл:** `hsl(var(--chart-N))`, `useTheme`/`mounted` салаагүй — dark горимд эхэндээ цайвар анивчихгүй.
- **Modal:** 40 overlay `bg-overlay` (Dialog руу шилжүүлэх нь 9-р үе шат, D-31).
- **Хэвлэх:** dark горимоос хэвлэхэд light token.
- **CHAT-002:** `sendMessage` throw хийвэл текст сэргэж input идэвхжинэ.
- **HR-008:** ажилтны жагсаалт, хүүхдийн бүртгэлд идэвхтэй урт чөлөөний төрөл + дуусах огноо (tooltip-д бүтэн нэр).
- CLAUDE.md: theme дүрэм, brand = primary (D-32).

## Хэрэглэгчид харагдах
- Төлөвийн өнгө нэгдсэн (emerald/green → нэг «success» г.м., D-33); badge текст арай бараан (тодосгол).
- Dark горим бүхэлдээ жинхэнэ бараан өнгөтэй болсон.
- Brand өнгө маш цайвар/бараан байгууллагад товч/холбоосын өнгө тодосголын хэмжээнд хүртэл шилжинэ.

## Шалгалт
- `npm run verify -- --e2e`: tsc, lint, vitest, build, e2e 69/69 ногоон.
- Visual snapshot (14 хуудас × light/dark × 1440/390) шинэчилсэн, өмнө/дараа `UI_REPORT.md`.
- Бие даасан давхар шалгалт (opus): Ноцтой 0; Дунд 1 (өнгө давхцал) засагдсан.

## Production
Schema, өгөгдлийн өөрчлөлт **байхгүй** — зөвхөн код deploy. Deploy-ийн дараа brand өнгөтэй байгууллагын товч/цэсийг хоёр горимд нүдээр шалгах.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
