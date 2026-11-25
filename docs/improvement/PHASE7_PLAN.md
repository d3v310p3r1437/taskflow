# 7-р үе шат — Хувилбар шинэчлэх (төлөвлөгөө)

Огноо: 2026-11-25. Branch: `improve/phase-7-deps` (master `ff7266f`-аас).
Эх сурвалж: PLAN.md §7, AUDIT_REPORT «7. Хувилбар», `audit/sections/J.md` §1 (DEP), DEP-004 (хойшилсон).

## Одоогийн байдал (2026-11-25, `npm outdated` / `npm audit`)
- `npm audit`: 55 (critical 0, high 10, moderate 45). Аудитын үед 65 (critical 3) байсан — DEP-001/002/003 3-р үе шатанд засагдсан.
- Node: Docker `node:22-alpine` (production), CI `node-version: 24`, локал v24.16.0, `@types/node ^20` — **гурвуулаа зөрүүтэй** (D-37).
- Үлдсэн high: `xlsx` (засваргүй, DEP-004), `@tiptap/core` 3.27.1 pin (`mergeAttributes __proto__`, Markdown ReDoS), `prosemirror-view` (paste XSS), `undici`, `@xmldom/xmldom`, `nanoid`, `js-yaml`, `brace-expansion`, `source-map-js`, `vite` (сүүлийн 4 нь dev/build хэрэгсэл).
- Худал засвар (хэрэглэхгүй): `npm audit fix --force` нь `drizzle-kit` → 0.18.1, `exceljs` → 3.4.0 руу **бууруулна**. esbuild (drizzle-kit, dev-only) ба uuid (exceljs, `buf` параметр ашигладаггүй) нь эрсдэл бага → бүртгээд үлдээнэ.

## Багцууд

### 7.1 — minor/patch нэг багцаар (зөвшөөрөлгүй хийж болно, PLAN §4)
| Сан | Одоо → Шинэ | Тайлбар |
|---|---|---|
| `next`, `eslint-config-next` | 16.4.5 → 16.4.6 | pin хэвээр (exact) |
| `react`, `react-dom` | 19.2.6 → 19.3.1 | pin; `@types/react` 19.3.1, `@types/react-dom` 19.3.0 + `overrides` синк |
| `better-auth` | 1.7.15 → 1.7.28 | pin; schema өөрчлөлт шаардах эсэхийг changelog-оос шалгана (шаардвал зогсоож асууна) |
| `@tiptap/*` (бүгд) | 3.27.1/3.28.0 → 3.35.0 | high advisory засна; pin + `overrides` (`@tiptap/core`, `@tiptap/pm`) хамт 3.35.0 — давхар хувилбар үүсэхгүй байх зорилготой pin-ийг хадгална. `prosemirror-view` дагаж шинэчлэгдэнэ |
| `zod` | 4.4.3 → хамгийн сүүлийн 4.x | DoS advisory |
| `drizzle-orm` / `drizzle-kit` | 0.45.4 / 0.31.11 | patch |
| `@radix-ui/*`, `lucide-react`, `react-hook-form`, `recharts`, `sonner`, `tailwind-merge`, `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `mammoth`, `tsx`, `@playwright/test`, `@axe-core/playwright`, `vitest` 4.1.x, `@types/leaflet`, `@eslint/eslintrc` | wanted | `vitest` 4.1.12 нь `@vitest/mocker` advisory-г засна |
| transitive | `npm update` | `undici`, `nanoid`, `js-yaml`, `brace-expansion`, `source-map-js`, `vite`, `@xmldom/xmldom`, `minimatch` |

Шалгалт: `npm run verify --e2e` (tsc → lint → vitest → build → guard e2e + visual). Visual зөрүү гарвал (lucide icon, radix, recharts) санаатай эсэхийг screenshot-оор харж, санаандгүй бол тухайн санг буцаана. Commit: 1–3 (core / UI сангууд / tooling).

### 7.2 — `xlsx` солих (DEP-004, сан солих → **D-35 зөвшөөрөл**)
Хэрэглээ 4 газар: `quiz-import.ts:44`, `crossword-import.ts:44`, `wordsearch-import.ts:45` (сервер, хэрэглэгчийн файл parse) + `file-preview-dialog.tsx:83` (клиент preview). `exceljs` аль хэдийн хамаарал (export/template-д).
- Зөвлөмж (а): серверийн 3 импортыг `exceljs`-ээр уншдаг нэг туслах `src/lib/excel/read-sheet.ts` болгох (мөр → `unknown[][]`, одоогийн `sheet_to_json({header:1})`-тэй ижил хэлбэр), preview-г мөн `exceljs`-ээр (dynamic import) → `xlsx`-ийг package.json-оос хасна. Импортын одоогийн unit/e2e тест (quiz Excel import preview→commit) хэлбэр хадгалагдсаныг баталгаажуулна. Тэмдэглэл: `exceljs` нь `.xls` (хуучин binary) уншихгүй — импорт аль хэдийн `sniffExcel` magic bytes-аар `.xlsx` шаарддаг эсэхийг шалгана; preview дэх `.xls`/`.csv` дэмжлэг хасагдах эсэхийг тайланд бичнэ.

### 7.3 — major шинэчлэл, сан бүрээр тусдаа commit (**D-36 зөвшөөрөл**)
Дараалал (эрсдэл багаас), тус бүрд changelog-ийн breaking change → код засвар → verify. Унавал тухайн санг буцааж, шалтгааныг тайланд бичнэ.
| # | Сан | Одоо → Шинэ | Эрсдэл / хамрах хүрээ |
|---|---|---|---|
| a | `@types/node` | ^20 → D-37-ийн Node хувилбар | зөвхөн type |
| b | `dotenv` | 17 → 18 | `scripts/*` ба `with-dev-env.mjs` (`dotenv.parse`) |
| c | `isomorphic-dompurify` | 3.19 → 4.x | `src/lib/sanitize.ts` нэг цэг; sanitize тест байгаа. `overrides.dompurify`-г шаардлагагүй болбол хасна |
| d | `@hookform/resolvers` | 5 → 7 | бүх form (`zodResolver(...) as Resolver<T>` загвар); react-hook-form ба zod 4-тэй нийцлийг шалгана |
| e | `vitest` | 4 → 5 | зөвхөн тест; `vite-tsconfig-paths` нийцэл |
| f | `postgres` | 3 → 4 | **DB драйвер** (`src/db/index.ts` 3 client, drizzle адаптер `drizzle-orm/postgres-js`). Drizzle 0.45 v4-ийг дэмжихгүй бол хойшлуулна |
| g | `eslint` | 9 → 10 | `eslint-config-next` 16.4.x ESLint 10-ийг дэмжих эсэхээс хамаарна; дэмжихгүй бол хойшлуулна. `eslint-suppressions.json` baseline |
| h | `typescript` | 5.9 → 7 | Go дээрх шинэ compiler; Next.js 16 build, `drizzle-kit`, `tsx`-ийн нийцэл тодорхойгүй. Зөвлөмж: **хойшлуулах** (5.9 дэмжигдсэн хэвээр), ROADMAP-д тэмдэглэх |

### 7.4 — хаалт
`npm audit` өмнө/дараа, `FINDING_STATUS.md` (DEP-004), `DEPLOYMENT.md` «Сайжруулалтын 7-р үе шат» (зөвхөн код + `npm ci`, schema өөрчлөлтгүй — better-auth шаардахгүй бол), `PR_phase-7.md`, бие даасан давхар шалгалт (opus): 7.2 (импортын хэлбэр ижил эсэх) ба 7.3-f/d.

## Шийдвэр шаардсан асуултууд → DECISIONS.md D-35…D-37
Хэрэглэгч бүгдийг зөвлөмжөөр баталсан (2026-11-25): D-35 (а) exceljs, D-36 (а), D-37 (а) Node 22.

## 7.3 урьдчилсан судалгаа (release notes, 2026-11-25)
- `isomorphic-dompurify` 4: функцийн өөрчлөлтгүй, зөвхөн Node `^22.22.2 || ^24.15.0` шаардана → D-37-тэй нийцнэ.
- `@hookform/resolvers` 6/7: breaking нь зөвхөн effect-ts ба typebox resolver-т; zodResolver өөрчлөлтгүй (7.0.7 zod 4 overload засвар).
- `dotenv` 18: `.env.vault` ба preload хасагдсан, injection мессеж stderr руу; `import "dotenv/config"` ба `parse()` хэвээр — төсөлд vault/preload байхгүй.
- `vitest` 5: Node 22 + Vite 6.4; mock-ийг тест бүрийн өмнө цэвэрлэдэг болсон, ancestor config хайхгүй. Төслийн config энгийн.
- `postgres` 4 — **хойшлуулна**: `infer: false` анхдагч болсон (параметрийн төрлийг сервер шийднэ), `timestamp`/`date`-ийг UTC гэж уншдаг/бичдэг, `PGSSLMODE` уншдаг болсон, транзакцийн дүрэм чангарсан (`UNSAFE_TRANSACTION`, `TRANSACTION_ROLLED_BACK`). Release notes-д drizzle-orm-ийн нийцлийн тухай юу ч дурдаагүй. Огнооны утга чимээгүй өөрчлөгдөх эрсдэлтэй (phase 4-ийн сургамж: `sql`` `-д Date), тестээр бүрэн барихгүй → ROADMAP (drizzle v4 дэмжлэг зарлахад).
- `eslint` 10 — **хойшлуулна**: `eslint-plugin-react` (PR #4022 нээлттэй), `eslint-plugin-import` (ESLint 10-тай release гараагүй) — `eslint-config-next` 16.4-ийн хамаарал. Тэдгээр гарахад.
- `typescript` 7 — D-36-аар хойшилсон.
