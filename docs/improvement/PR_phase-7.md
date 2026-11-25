# Сайжруулалтын 7-р үе шат — Хувилбар шинэчлэх

Branch `improve/phase-7-deps` → `master`. Төлөвлөгөө `PHASE7_PLAN.md`; шийдвэр D-35 (exceljs), D-36 (major нэг нэгээр, TS 7 хойшлох), D-37 (Node 22) — хэрэглэгч баталсан 2026-11-25.

## Юу өөрчлөгдсөн
**Minor/patch (7.1):** next/eslint-config-next 16.4.6, react/react-dom 19.3.1 (+types, overrides), better-auth 1.7.28 (шинэ DB багана шаардахгүй — `getAuthTables` шалгасан), @tiptap/* 3.35.0 (pin + overrides — tiptap peer нь core/pm-ийн яг хувилбар), zod 4.6.7, drizzle-orm 0.45.4 / drizzle-kit 0.31.11, radix, lucide, react-hook-form, recharts, tailwind, playwright, vitest 4.1.12 г.м.

**Node 22 (D-37):** CI `node-version: 22`, `@types/node ^22`, `engines: ^22.22.2 || >=24.15.0` — production runtime (v22.23.5)-тэй нийцнэ.

**`xlsx` → exceljs (7.2, DEP-004):** `src/lib/excel/read-sheet.ts` — эхний sheet-ийг мөрийн массив болгоно (мөр i = sheet-ийн мөр i+1, хоосон нүд "", rich text/формулын үр дүн/hyperlink → текст). Тест/үгийн сүлжээ/үг олдогийн импорт ба файлын preview үүнийг ашиглана. `xlsx` хасагдсан.
- DoS хамгаалалт (exceljs-ийн loader хатуужаагүй): jszip pre-pass (D-38) — зөвхөн workbook, rels, sharedStrings, styles ба эхний sheet-ийг задлах явцад байт хязгаартай задална, бусад sheet/media/drawing-ийг хаяна, `definedNames`/`<cols>` хасна (XML-ийг regex-гүй шугаман scan-аар); zip entry ≤ 1 000 (central header тоолж), rich-text run ≤ 100 000, sheet ≤ 8 MB, sharedStrings ≤ 6 MB, нүд/мөр ≤ 128, процесс дотор нэг уншилт зэрэг (30 с timeout); дээр нь exceljs `ignoreNodes` (merge, data validation, hyperlink, cols), мөр (импорт 1 000, preview 5 000), нүд/мөр 256, багана 64. `jszip` нь exceljs-ийн хамаарал (lock-д байсан 3.10.2) — шууд хамаарал болсон.
- Хэрэглэгчид харагдах өөрчлөлт: хуучин `.xls` (binary) импорт → «Хуучин .xls формат дэмжигдэхгүй. Excel-ээр .xlsx болгож хадгалаад дахин оруулна уу.»; файл сонгогч зөвхөн `.xlsx`; хэт том файл → «Файл хэт олон мөртэй байна…». Merge хийсэн нүдний «дагалдах» нүд хоосон (хуучинтай адил).

**Major (7.3):** dotenv 18, isomorphic-dompurify 4 (функцийн өөрчлөлтгүй; `overrides.dompurify` хэвээр — jspdf), @hookform/resolvers 7 (zodResolver өөрчлөлтгүй), vitest 5.
**Хойшилсон (ROADMAP RM-11):** postgres 4 (параметрийн төрөл/огнооны UTC/транзакцийн зан төлөв өөрчлөгдсөн, drizzle дэмжлэг тодорхойгүй), eslint 10 (eslint-plugin-react/import дэмжээгүй), typescript 7.

## Аюулгүй байдал
`npm audit`: 55 (critical 0, high 10, moderate 45) → **6 moderate, high 0**. Үлдсэн: drizzle-kit → esbuild (dev-only), exceljs → uuid (`buf` параметр ашиглагдаагүй); `npm audit fix --force` нь эдгээрийг хуучин хувилбар руу бууруулдаг тул хэрэглээгүй.

## Шалгалт
- `npm run verify --e2e` ногоон: tsc, lint (0 алдаа), vitest (read-sheet 18 тест), build, e2e 72/72 (visual өөрчлөлтгүй) — засвар бүрийн дараа бүрэн дахин.
- Шинэ тест: `src/lib/excel/read-sheet.test.ts` (хэлбэр, merge, DoS bomb, хязгаар), `tests/e2e/guard/flows/phase7-excel-import.spec.ts`.
- Хөтчөөр: файлын хадгалагчийн `.xlsx` preview.
- Бие даасан давхар шалгалт (opus) 5 удаа: эхнийх Ноцтой 1 (merge задрал) + Дунд 2; засварынх Ноцтой 2 (`<cols>`, `definedNames`) + Дунд 1 → D-38 pre-pass; гурав дахь нь D-38-д regex O(n²) (Ноцтой) + entry/run (Дунд) олж засагдсан; дөрөв дэх нь splice bypass (Ноцтой) + EOCD хуурах/санах ой (Дунд) олж засагдсан; тав дахь нь засваруудыг баталгаажуулж (fuzz 0 hang), хязгаар доторх ~1.1 GB тохиолдлыг олсон → хязгаарыг чангалсан (+84 MB). Үлдсэн Бага: зайтай хаалтын таг → «уншиж чадсангүй», preview-ийн ерөнхий мессеж. Bomb тестүүд pre-pass-гүй бол heap OOM-оор унадгийг mutation-оор баталсан.

## Production
`DEPLOYMENT.md` «Сайжруулалтын 7-р үе шат»: зөвхөн код, schema/өгөгдөл/эрхийн өөрчлөлтгүй; `docker compose build --pull app` (Node ≥ 22.22.2).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
