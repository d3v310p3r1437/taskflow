# TaskFlow — Хуудасны бүтэц ба нэгтгэх боломж (PAGE_CONSOLIDATION)

> **Бие даасан хяналт (1.5-р үе шат):** `audit/verify/page-consolidation-review.md` — Зөвлөе 8 (PC-01, 05, 08, 14, 23, 26, SP-03, SP-04), Нөхцөлтэй 22 (нэмэх нөхцөлүүд тэнд), **Зөвлөхгүй 5** (PC-03 A хувилбар — B зөвлөе, PC-06, PC-19, PC-27, PC-28). Санал бүрийг батлахдаа тэр файлын нөхцөлийг хамт уншина уу.

> PLAN.md §1.Е-ийн дагуу. Огноо: 2026-11-11. Салбар: `improve/phase-1-audit`. Зөвхөн баримт; код, DB, git-д хүрээгүй.
> Эх сурвалж: `FEATURE_MAP.md` (§4 sitemap, §5), `modules/platform.md` (sidebar цэсний бүтэн жагсаалт), `modules/<модуль>.md` §12, `audit/access-matrix.json` (6 үүрэг × 101 URL), `USER_SUGGESTIONS.md` (U-05, U-06, U-09), болон хуудасны код (`src/app/(app)/(guarded)/**`, `src/components/layout/sidebar.tsx`, `src/server/actions/*`).
> Дүрэм: нотолгоогүй дүгнэлт гаргаагүй. Эргэлзээтэй зүйлийг "Тодорхойгүй" гэж тэмдэглэв. Код ажиллуулж UI шалгаагүй (runtime туршаагүй) — доорх зүйл код/баримт уншлагад тулгуурласан.
> **Санал бүр бие даан батлах/татгалзах боломжтой** (хамаарал/зөрчил нь санал бүрийн "Хамаарал" мөрөнд). Хэрэглэгчийн шийдвэрийн талбар: `Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх`.

## 1. Хураангуй

| Үзүүлэлт | Тоо |
|---|---|
| Нийт хуудас (`page.tsx`, кодоор `find src/app -name page.tsx`) | **125** (FEATURE_MAP-тай тохирно; `(app)` доор 122) |
| Sidebar цэг / бүлэг | **59** (58 бүлэгт + "Тохиргоо") / **14** |
| Нэгтгэх санал | **29** (PC-01 … PC-29) |
| Задлах санал | **6** (SP-01 … SP-06) + 7 хяналтад |
| Навигацийн асуудал | **12** (NV-01 … NV-12) |
| Бүх зөвлөмж батлагдвал | route ≈ 125 → 82 (−43), sidebar 59 → ≈ 30 (−29), бүлэг 14 → 10 |

Санал бүрийн зөвлөмж (хэрэглэгч бие даан шийднэ):
- **Батлахыг зөвлөнө (бага эрсдэл, өндөр ашиг):** PC-01, 04, 11, 15, 18, 08, 24, 26.
- **Бизнес шийдвэр шаардсан:** PC-20 (Хэрэглэгч ↔ Ажилтан, A/B/C).
- **Хойшлуулах/татгалзахыг зөвлөнө:** PC-03 (A — B хувилбараар л), PC-06, PC-19, PC-28.
- **Бусад:** PC-02, 05, 07, 09, 10, 12, 13, 14, 16, 17, 21, 22, 23, 25, 27, 29 — дунд/бага ач холбогдол, бие даасан.
- Бүх tab-ын санал `?tab=` URL синк ба `redirects()` дэд бүтцээс хамаарна (NV-08, NV-09; §5.4 алхам 1) — одоо `next.config.ts`-д redirect **0**.
- Мэдэгдлийн `link`-д нөлөөлөх нь **зөвхөн** `/hr/change-requests` (PC-18) ба `/evaluations/360/my` (PC-10); бусад ~25 төрлийн link (`/my-profile`, `/tasks/{id}`, `/meetings/{id}`, `/leave`, `/quiz` …) өөрчлөгдөхгүй.
- Зөрчилтэй саналууд: PC-28 ↔ PC-07/08/09/11/15/17; PC-06 ↔ PC-07/08/16/17; PC-05 ↔ PC-27 (ХАБЭА-ийн байршил).
- Тодорхойгүй (нотлоогүй): runtime-д хэмжээгүй (товшилт, ачаалал); okr/review360 код туршаагүй; `/work-schedule`-ийн бүлэг; feed ↔ announcements-ийн бизнес давхцал.


---

## 2. Нэгтгэх нэр дэвшигчид

Уншихад зориулсан тэмдэглэгээ:
- **Эрх**: нэгтгэсэн хуудсанд tab бүр өөрийн эрхээ (`PermissionGate` + сервер `requirePermission`) хадгална; хуудасны орох gate = tab-уудын эрхийн OR; sidebar `anyPermission`. Эрхийн нэр өөрчлөгдөхгүй гэж үзэв (шинэ эрх нэмэхгүй).
- **URL**: "Redirect" = хуучин URL `next.config.ts` `redirects()` (одоо **0 redirect** тохируулсан — `grep redirect next.config.ts` = 0) эсвэл хуудас доторх `redirect()`-ээр шинэ URL руу. Хуучин мэдэгдлүүд DB-д `link` хэлбэрээр хадгалагдсан тул redirect-ийг **байнгийн** байлгана.
- **Notify link**: `src/server`, `src/lib` дахь `link:` утгуудаас (grep) гаргасан — `/my-profile` (37), `/tasks/{id}` (9), `/meetings/{id}` (9), `/quiz` (5), `/leave` (4), `/requests/{id}` (3), `/letters/{id}` (3), `/evaluations/{id}` (3), `/hr/change-requests` (2), `/feed` (2), `/evaluations/360/my` (2), `/surveys`, `/meetings`, `/hr`, `/announcements/{id}`, `/quiz/live/{id}`, `/crossword/attempts/{id}`, `/wordsearch/attempts/{id}` (тус бүр 1). Дотроос **зөвхөн `/hr/change-requests` ба `/evaluations/360/my`** нь хуудас нэгтгэхэд нөлөөлж болох route (PC-10, PC-18). Бусад санал notify link-д хамаарахгүй.
- **Кодын лавлагаа тоо** ("src-д N цэг") = sidebar-аас бусад `.ts/.tsx`-д тухайн route string-ийн хэрэглээний ойролцоо тоо (`href`, `router.push`, `revalidatePath`) — шинэчлэх ажлын хэмжээг үнэлэхэд.
- **Ач холбогдол**: Өндөр = алдаа/эрсдэл бууруулна эсвэл өдөр тутмын гол урсгал; Дунд = цэс/ойлгомж сайжирна; Бага = гоо сайхан/ховор хэрэглээ.
- **Ажлын хэмжээ**: S ≤ 0.5 өдөр, M ≈ 1–2 өдөр, L ≈ 3–5 өдөр, XL > 1 долоо хоног (хүний ажлын ойролцоо тооцоо, зөвхөн харьцуулалтад).

### Нэгдсэн эмхэтгэл (дэлгэрэнгүйг доор)

| ID | Нэр | Төрөл | Нөлөөлөх route | Ач | Хэмжээ |
|---|---|---|---|---|---|
| PC-01 | Тоглоомын тайлангуудыг `/quiz/report`-д | давхцал | −2 | Өндөр | M |
| PC-02 | Тест/тоглоомын "удирдах" жагсаалтууд | давхцал | −2 | Дунд | M |
| PC-03 | Асуултын сангууд (3) | давхцал | −2 (сонголт) | Бага | L |
| PC-04 | Sidebar: 3 тоглоомын бүлгийг 1 болгох | цэс | sidebar −5 | Өндөр | S |
| PC-05 | `/settings/*` дэд цэс (layout) | тархсан тохиргоо | 0 | Дунд | M |
| PC-06 | Модулийн тохиргооны цэсийг `/settings` руу | тархсан тохиргоо | 0 (sidebar −6) | Бага | M |
| PC-07 | OKR 4 хуудас → `/okr` tab | давхцал | −3 | Дунд | M |
| PC-08 | KPI 3 хуудас → `/kpi` tab | бага агуулга | −2 | Дунд | S |
| PC-09 | Үнэлгээ: жагсаалт + тайлан + миний | жагсаалт/тайлан | −2 | Дунд | M |
| PC-10 | 360°: `/360` + `/360/my` + үр дүнд орох зам | жагсаалт | −1 | Дунд | S |
| PC-11 | Даалгаврын 3 жагсаалт → `/tasks` tab | давхцал | −2 | Өндөр | M |
| PC-12 | `/tasks/new` → drawer | үүсгэх хуудас | −1 | Дунд | M |
| PC-13 | Хурал: жагсаалт + тайлан | жагсаалт/тайлан | −1 | Бага | S |
| PC-14 | `/meetings/new` → dialog | үүсгэх хуудас | −1 | Бага | S |
| PC-15 | Амралт: хүсэлт/календарь/үлдэгдэл → `/leave` tab | тархсан | −3 | Өндөр | M |
| PC-16 | Амралтын дүрэм + баяр → "Тохиргоо" tab | тархсан тохиргоо | −2 | Дунд | S |
| PC-17 | Цагийн хуваарь 4 хуудас → tab | тархсан | −3 | Дунд | M |
| PC-18 | HR: дашбоард + хүүхэд + хүсэлт → `/hr` tab | тархсан | −3 | Өндөр | M |
| PC-19 | `/hr/[id]/edit` → `/hr/[id]` дотор | засах хуудас | −1 | Бага | M |
| PC-20 | Хэрэглэгч (`/users`) ↔ Ажилтан (`/hr`) давхцал | давхцал | Тодорхойгүй | Өндөр | XL |
| PC-21 | Бүтцийн жижиг CRUD форм хуудас → dialog | үүсгэх/засах | −8 | Дунд | L |
| PC-22 | "Бүтэц" hub: нэгж + нэгжийн төрөл + албан тушаал | тархсан | −2 | Дунд | M |
| PC-23 | Зарлал: жагсаалт + удирдах | давхцал | −1 | Бага | S |
| PC-24 | Судалгаа: миний + удирдах | жагсаалт | −1 | Дунд | S |
| PC-25 | Судалгааны дэлгэрэнгүй + тайлан | дэлгэрэнгүй | −1 | Бага | S |
| PC-26 | Хүсэлтийн тайлан → `/requests` tab | тайлан | −1 | Бага | S |
| PC-27 | ХАБЭА заавар + танилцсан тайлан | тархсан | −1 | Бага | S |
| PC-28 | "Миний ..." self-service hub (**PC-07/08/09/15/17-тэй ЗӨРЧИЛДӨНӨ**) | давхар зам | —  | Дунд | L |
| PC-29 | crossword/wordsearch кодын давхардал (хуудас өөрчлөхгүй) | давхардсан бүтэц | 0 | Дунд | L |

---

### PC-01 — Тоглоомын тайлан: `/crossword/report` + `/wordsearch/report` → `/quiz/report`

- **Хуудсууд:** `/crossword/report` (31 мөр page + 416 мөр компонент), `/wordsearch/report` (31 + 414), `/quiz/report` (46 + 1942, 7 tab: Нэгдсэн, Уралдаан, Үгийн сүлжээ, Үг олдог, Энгийн, Заавал, Дадлага).
- **Шалтгаан (нотолгоо):**
  - `quiz/report/_components/QuizCrosswordTab.tsx` (66 мөр) нь `CrosswordReportData` төрөл болон `crossword/report`-ийн `ByCrosswordTable`/`ByEmployeeTable` хүснэгтийг дахин ашигладаг; 4 KPI карт (Нийт үгийн сүлжээ, Оролдлого, Дундаж оноо, Дундаж хугацаа) тэр чигээрээ `CrosswordReportClient.tsx:46-50`-тай давхцана. Wordsearch ижил (`QuizWordSearchTab.tsx` 64 мөр).
  - `CrosswordReportClient` ↔ `WordSearchReportClient` нормчилсон diff: 129 vs 127 мөр, ялгаатай мөр **12**; `ReportTables` 287 vs 287, ялгаа 66.
  - Хэрэглэгч тайлан гурван газраас хайх ёстой: sidebar-ын 2 "Тайлан" (ижил нэртэй) + `/quiz/report` (sidebar-д байхгүй, `/quiz` "Тайлан" товчоор).
- **Санал болгох шийдэл:** Тусдаа 2 хуудсыг устгаж, `/quiz/report`-ийн "Үгийн сүлжээ"/"Үг олдог" tab-д dedicated хуудасны бүх хэсгийг (огнооны шүүлт, "тус бүрээр", "ажилтнаар", leaderboard) нэгтгэнэ. Tab-ыг URL-д хадгална (`?tab=crossword`).
- **Хуучин хуудасны боломжийн шалгах жагсаалт:**
  - [ ] 4 KPI карт (Нийт үгийн сүлжээ / Оролдлого / Дундаж оноо % / Дундаж хугацаа мин:сек)
  - [ ] Эхлэх/Дуусах огнооны шүүлт
  - [ ] "Үгийн сүлжээ тус бүрээр" хүснэгт (Гарчиг, Тоглосон хүн, Таасан, Дундаж хугацаа, Дундаж %), хайлт
  - [ ] Тор тус бүрийн leaderboard (`getCrosswordLeaderboard`: Байр, Ажилтан, Оноо, Таасан, Хугацаа, Илгээсэн)
  - [ ] "Ажилтнаар" хүснэгт (Ажилтан, Үгийн сүлжээний тоо, Дундаж %)
  - [ ] Wordsearch-ийн ижил 4 хэсэг (WordSearchReportTables)
  - [ ] "Тор/puzzle удирдах" руу буцах холбоос (`crossword/report/page.tsx:18`)
  - [ ] Хоосон өгөгдлийн EmptyState
  - [ ] `crossword:manage` / `wordsearch:manage` эрхээр хязгаарлах (одоо `getCrosswordReport` → `requirePermission("crossword:manage")`, `crossword-report.ts:91`)
- **Эрхэд үзүүлэх нөлөө:** `/quiz/report` одоо "бүгд (scope)" нээлттэй. Crossword/wordsearch tab-ыг зөвхөн `*:manage` эрхтэй хүнд харуулах (одоо `getCrosswordTabAvailability` tab-ийн харагдацыг шийддэг — шалгалтын логикийг хэвээр хадгална). Эрх нэмэгдэхгүй; Тодорхойгүй: `getCrosswordTabAvailability` дотор эрхийн шалгалт хийдэг эсэх (баримтжуулаагүй).
- **URL-д үзүүлэх нөлөө:** Redirect: `/crossword/report` → `/quiz/report?tab=crossword`, `/wordsearch/report` → `/quiz/report?tab=wordsearch`. Notify link: хамаарахгүй. Кодын лавлагаа: `/crossword/report` 0, `/wordsearch/report` 0 (зөвхөн sidebar). `/quiz/report` 1 (`quiz/page.tsx:36`).
- **Эрсдэл:** Хоёр тайлангийн шүүлтүүд (огноо) нийтлэг `/quiz/report` шүүлтүүртэй зөрчилдөж болно (Тодорхойгүй — `QuizReportClient` шүүлтийн бүтэц нарийвчлан шалгаагүй). Tab-уудын lazy cache (`QuizReportClient` `cache[tab]`) дахь `key` логик шинэ tab-д тохирох эсэх.
- **Ач холбогдол:** Өндөр. **Хэмжээ:** M. **Хамаарал:** PC-04-ийн урьдчилсан нөхцөл (sidebar-аас 2 "Тайлан" хасахад). Бие даан батлах боломжтой.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-02 — Тест/тоглоомын "удирдах" жагсаалтууд: `/quiz/manage` + `/crossword/manage` + `/wordsearch/manage`

- **Хуудсууд:** `/quiz/manage` (39 мөр + 348 компонент `QuizManageClient`), `/crossword/manage` (39 + 267), `/wordsearch/manage` (39 + 248). Дэд: `/…/manage/new`, `/…/manage/[id]` (+ quiz `/[id]/edit`, `/live/new`).
- **Шалтгаан (нотолгоо):** Гурван жагсаалтын `page.tsx` бараг ижил (crossword vs wordsearch page diff 16 мөр); `CrosswordManageClient` vs `WordSearchManageClient` 267/248 мөр, ялгаатай мөр 167 (төрлийн нэрээр нормчилсны дараа) — хэсэгчлэн хуулбар. Sidebar-д "Тест удирдах", "Үгийн сүлжээ үүсгэх", "Үг олдог үүсгэх" 3 тусдаа цэс; нэг хэрэглэгч (`quiz:manage` + `crossword:manage` + `wordsearch:manage` — org-admin) 3 газраар явна.
- **Шийдэл:** Нэг `/quiz/manage` хуудас, дээр нь төрлийн tab ("Тест | Үгийн сүлжээ | Үг олдог"). `…/new`, `…/[id]` route хэвээр (өөр өгөгдөл/формтой), харин tab-аас "Шинэ" товч тохирох `/…/manage/new` руу. 
- **Хуучин хуудасны боломжийн шалгах жагсаалт:**
  - [ ] Жагсаалт (гарчиг, төлөв, оролцогч/хугацаа — баримтжуулсан хэмжээнд), төлөвөөр шүүх (Тодорхойгүй: яг шүүлтүүд — `QuizManageClient` дэлгэрэнгүй уншаагүй)
  - [ ] "Шинэ үүсгэх" товч (`crossword:manage` / `wordsearch:manage` / `quiz:manage` тус тусдаа gate)
  - [ ] Мөр бүрийн "дэлгэрэнгүй/засах/устгах" үйлдэл, ConfirmDialog
  - [ ] Quiz мөрөөс "Live session үүсгэх" (`router.push('/quiz/manage/live/new?quizId=…')`, `QuizManageClient.tsx:188`)
  - [ ] Crossword/Wordsearch мөрөөс төлөв шилжүүлэх, оролцогч харах — дэлгэрэнгүй хуудас (`/…/manage/[id]`) руу холбоос
- **Эрх:** Tab бүрийн харагдац `*:manage`-аар; бүх эрхгүй бол хуудас `/forbidden`. Ямар ч шинэ эрх үгүй.
- **URL:** Redirect `/crossword/manage` → `/quiz/manage?tab=crossword`, `/wordsearch/manage` → `/quiz/manage?tab=wordsearch`. Кодын лавлагаа: `/crossword/manage` 24, `/wordsearch/manage` 25 цэг (дотроо `/crossword/manage/new`, `/…/[id]` prefix, зарим нь буцах холбоос, `revalidatePath`) — **эдгээрийн ихэнх нь `/…/manage/[id]` дэд route тул өөрчлөгдөхгүй**; өөрчлөх хэсэг нь зөвхөн `/crossword/manage` (яг) буцах холбоос ба revalidate (`crossword/report/page.tsx:18`, `crossword/manage/[id]` breadcrumb). Notify link: хамаарахгүй (crossword → `/crossword/attempts/{id}`, wordsearch → `/wordsearch/attempts/{id}`).
- **Эрсдэл:** `/quiz/manage` одоо `quiz:manage` gate-тэй; tab-уудад өөр эрх тул "quiz:manage-гүй, crossword:manage-тай" хэрэглэгч байж болно → хуудасны gate OR болгох ёстой. Дэд хуудсууд (`[id]`) дээрх breadcrumb "Үгийн сүлжээ үүсгэх" → шинэ нэр.
- **Ач холбогдол:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-04-тэй зэрэг; PC-01-ээс бие даасан.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-03 — Асуултын сангууд: `/quiz/bank` + `/crossword/bank` + `/wordsearch/bank`

- **Хуудсууд:** `/quiz/bank` (35 + 1476 мөр, 6 компонент; `QuizBankClient` 541), `/crossword/bank` (34 + 755; `CrosswordBankClient` 328), `/wordsearch/bank` (34 + 807; `WordSearchBankClient` 374).
- **Шалтгаан:** Гурвуулаа "жагсаалт + Form dialog + Импорт dialog + Устгах товч" загвар (`QuestionFormDialog`/`WordFormDialog`, `ImportQuestionsDialog`/`ImportWordsDialog`, `DeleteQuestionButton`/`DeleteWordButton`). Crossword vs wordsearch ImportDialog-ийн ялгаатай мөр **21 / ~230**. Гэхдээ **өгөгдлийн загвар өөр** (quiz: асуулт+хариулт+ангилал+зураг; crossword: асуулт→үг; wordsearch: үг) тул нэг хүснэгт/форм болгох боломж **Бага** — зөвхөн tab-ын түвшинд нэгтгэж болно.
- **Шийдэл (2 хувилбар):**
  - **A (санал):** Хуудас хэвээр, зөвхөн sidebar-д PC-04-ийн дагуу нэг "Асуултын сан" цэс → `/quiz/bank` дотор tab; хуучин 2 route redirect.
  - **B:** Хуудас хэвээр үлдээж sidebar-д нэг цэс (tab-ыг sub-nav-аар). Хуудас устгахгүй.
- **Хуучин хуудасны боломжийн шалгах жагсаалт (A-д):**
  - [ ] Хүснэгт/хайлт/ангилал (quiz: `CategoryManager`) 
  - [ ] Асуулт/үг нэмэх/засах dialog (Zod validation)
  - [ ] Устгах (ConfirmDialog)
  - [ ] Excel импорт dialog + загвар татах (`/api/quiz/import-template`, `/api/crossword/import-template`, `/api/wordsearch/import-template`)
  - [ ] quiz: зураг upload (`QuizImageUpload`)
  - [ ] Эрх: тус бүр `*:manage`
- **Эрх:** Одоогийн `*:manage` 3 эрх tab бүрт хэвээр. **URL:** A-д redirect `/crossword/bank` → `/quiz/bank?tab=crossword`, `/wordsearch/bank` → `…?tab=wordsearch`; src-д 5/5 цэг (ихэнх нь sidebar/revalidatePath). Notify link хамаарахгүй.
- **Эрсдэл:** Хамгийн том (3 бие даасан CRUD-г нэг хуудсанд оруулах → state/preformance, `QuizBankClient` 541 мөр өөрөө хүнд); ашиг бага. **Санал:** B-ээс эхлэх.
- **Ач холбогдол:** Бага. **Хэмжээ:** L (A) / S (B). **Хамаарал:** PC-04.
- Шийдвэр: ☐ A ☐ B ☐ Татгалзах

### PC-04 — Sidebar: ТЕСТ/ШАЛГАЛТ + ҮГИЙН СҮЛЖЭЭ + ҮГ ОЛДОГ → нэг "ТЕСТ, ТОГЛООМ" бүлэг

- **Хуудсууд:** Sidebar (`sidebar.tsx:65-199`) — одоо 3 бүлэг, `quiz`: Миний тест, Тест удирдах, Асуултын сан (3); `crossword`: Асуултын сан, Үгийн сүлжээ үүсгэх, Тайлан (3); `wordsearch`: Үгийн сан, Үг олдог үүсгэх, Тайлан (3) = **9 цэг**. Org-admin-д бүгд харагдана.
- **Шалтгаан:** Нэр давхцал ("Тайлан" ×2, "Асуултын сан"/"Үгийн сан"), `/quiz/report` sidebar-д байхгүй; хэрэглэгч ямар бүлэгт ямар хуудас байгааг тааварлах шаардлагатай.
- **Шийдэл:** Нэг бүлэг "ТЕСТ, ТОГЛООМ": `Миний тест`, `Удирдах` (PC-02), `Асуултын сан` (PC-03), `Тайлан` (PC-01) = 4 цэг (−5). PC-01/02/03 батлагдаагүй бол хуучин 9 цэгийг нэг бүлэгт нэгтгэж зөвхөн нэрийг ялгах (Тайлан → "Үгийн сүлжээний тайлан").
- **Шалгах жагсаалт:**
  - [ ] Quiz-taker горим (`quizTakerMode`) → зөвхөн "Миний тест" харагдах (`sidebar.tsx:338-345`)
  - [ ] complianceLocked → "Заавал тест" горим
  - [ ] `canSee` (`permission`, `anyPermission`) логик хэвээр
  - [ ] Active шалгалт (`startsWith`) шинэ route-д зөв
  - [ ] Badge-ууд (`/hr/change-requests`, `/announcements`, `/letters`, `/requests`) өөрчлөгдөхгүй
- **Эрх:** Өөрчлөлтгүй. **URL:** Өөрчлөлтгүй (зөвхөн цэс). **Эрсдэл:** Бага. **Ач:** Өндөр. **Хэмжээ:** S.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-05 — Тохиргооны хуудсуудад нэгдсэн дэд цэс: `/settings` layout

- **Хуудсууд:** `/settings` (103 мөр, 5 карт: `SETTINGS_CARDS`), `/settings/values` (26 + 320), `/vision` (18 + 69), `/settings/competencies` (26 + 230), `/settings/badges` (31 + 678), `/safety-briefings` (18 + 114).
- **Шалтгаан:** 5 тохиргооны хуудас 3 өөр prefix-тэй (`/settings/*`, `/vision`, `/safety-briefings`) → тохиргооны дотроос нөгөөд очихдоо `/settings` карт руу буцах ёстой. `/settings` нь эрх шалгадаггүй, дотор нь карт шүүнэ (`settings/page.tsx:57`). Тохиргоо цэс sidebar-ын доод хэсэгт, төв хуудсаас карт сонгоно. Мөн CLAUDE.md-д заасан `/settings/evaluation` карт хэрэгжээгүй (FEATURE_MAP §5.4).
- **Шийдэл:** `src/app/(app)/(guarded)/settings/layout.tsx` — зүүн талын дэд цэс (эрхээр шүүгдсэн), `/vision` → `/settings/vision`, `/safety-briefings` → `/settings/safety`. Хуудсууд тусдаа route хэвээр (бүрэн нэгтгэхгүй — tab-route загвар), гэхдээ нэг layout/breadcrumb.
- **Шалгах жагсаалт:**
  - [ ] Үнэт зүйл CRUD + эрэмбэ (`values:manage`)
  - [ ] Алсын хараа/эрхэм зорилго (`organizations:update`)
  - [ ] Ур чадварын сан (`review:manage`)
  - [ ] Цол тохиргоо: жагсаалт, tier, олгох, дахин тооцох (`badge:manage`)
  - [ ] ХАБЭА заавар нэгж бүрээр (`safety:manage` эсвэл `:unit`)
  - [ ] Карт бүрийн эрхийн шүүлт (restricted/compliance/quizTaker үед далдлах)
  - [ ] Брэнд өнгө/дарк горим
- **Эрх:** Өөрчлөлтгүй (карт → дэд цэсийн зүйл). `/settings` өөрөө session-only хэвээр байх эсэх: Тодорхойгүй/шийдвэр шаардлагатай (аудит SEC-003-тай холбоотой).
- **URL:** Redirect `/vision` → `/settings/vision`, `/safety-briefings` → `/settings/safety`. src-д `/vision` 2, `/safety-briefings` 2, `/settings/values` 5 цэг. Notify link хамаарахгүй.
- **Эрсдэл:** Бага. `/vision` нь briefings модалд (`org_vision`) хамаарна — зөвхөн route нэр. **Ач:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-27-тай (ХАБЭА). Бие даан батлах боломжтой.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-06 — Модулийн тохиргооны цэсийг sidebar-аас `/settings`-д шилжүүлэх (сонголт)

- **Хуудсууд:** `/kpi/manage`, `/okr/manage`, `/leave/rules`, `/leave/holidays`, `/work-schedule` (Цагийн төрлүүд), `/work-schedule/positions` — 6 тохиргооны цэс модулийн бүлэгт сарнисан ("KPI тохиргоо", "OKR тохиргоо", "Амралтын дүрэм", "Баярын өдрүүд", "Цагийн төрлүүд", "Албан тушаалын тохиргоо").
- **Шалтгаан:** Нэр "тохиргоо" ба эрх (`kpi:manage`, `okr:manage`, `leave:manage`, `hr:write`, `schedule:manage`) өөр тул нэг газарт цуглуулах нь цэсийг богиносгоно (−6).
- **Эсрэг тал:** Менежерүүд тохиргоог өдөр тутам хэрэглэдэг бол товшилт нэмэгдэнэ (одоо 1 → 2); өгөгдөл ба дэлгэрэнгүй ажил нь тухайн модулийн контекстээс салах.
- **Шийдэл:** `/settings`-д "Модулийн тохиргоо" бүлэг (картууд), sidebar-аас 6 цэг хасна. **Санал: ТАТГАЛЗ** — PC-07, PC-08, PC-16, PC-17 нь хүссэн ихэнх ашгийг (tab-аар) өгөх тул энэ нь давхар; хэрэв тэдгээрийг батлахгүй бол энийг сонгож болно.
- **Шалгах жагсаалт:** (хуудас устгахгүй тул бүх боломж хэвээр) — [ ] Эрх тус бүрээр карт харагдах; [ ] `/settings` дахь карт тус бүрийн активчилсан холбоос; [ ] sidebar active-state.
- **Эрх:** Өөрчлөлтгүй. **URL:** Өөрчлөлтгүй (зөвхөн цэсний байршил). **Эрсдэл:** Товшилт нэмэгдэх. **Ач:** Бага. **Хэмжээ:** M. **Зөрчил:** PC-07, 08, 16, 17-той давхар (зөвхөн нэгийг сонго).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-07 — OKR: `/okr` + `/okr/my` + `/okr/report` + `/okr/manage` → `/okr` (tab)

- **Хуудсууд:** `/okr` (page 60 мөр), `/okr/my` (116), `/okr/report` (37), `/okr/manage` (65). Нийт `okr/_components` 6 файл, 1398 мөр (`OkrTreeView` 390, `OkrDialogs` 427, `OkrCycleManager`, `CycleSelect`, `okr-ui`).
- **Шалтгаан (нотолгоо):** `/okr` ба `/okr/manage` **ижил `OkrTreeView` + `CycleSelect` + `getOkrTree` + `getOkrUnitOptions`** ашиглана (`okr/page.tsx:5-6,35-36`; `okr/manage/page.tsx:6-8,30`); `/okr/manage` нь нэмэлтээр зөвхөн `OkrCycleManager` (мөчлөг CRUD)-тэй. Мөчлөг сонгох `getOkrCycles()` 3 хуудсанд давтагдана (`okr/page.tsx:14`, `my/page.tsx:31`, `manage/page.tsx:22`). Sidebar-д 4 цэг (Зорилгын мод, Миний OKR, OKR тайлан, OKR тохиргоо).
- **Шийдэл:** `/okr` нэг хуудас, нэг мөчлөг сонгогч, tab: **Мод | Миний OKR | Тайлан | Мөчлөг** (сүүлийнх `okr:manage`). Мөчлөг сонголтыг URL-д (`?cycle=`) хадгална.
- **Хуучин хуудсуудын боломжийн шалгах жагсаалт:**
  - [ ] Мөчлөг сонгох (CycleSelect), идэвхтэй мөчлөг default
  - [ ] Зорилгын мод (org/unit/user түвшин, align/level guard), root нэмэх (`okr:manage`), нэгжийн сонголт
  - [ ] Зорилго/KR нэмэх, засах, устгах dialog (`OkrDialogs`), check-in, авто KR (`kpi` метрикээс)
  - [ ] Миний зорилго + нэгжийн + байгууллагын контекст (`getMyOkr`)
  - [ ] Нэгдсэн тайлан 3 түвшин (self/unit/org scope; хуудас эрх шалгахгүй — self scope бүгдэд)
  - [ ] Мөчлөг CRUD (`OkrCycleManager`): үүсгэх, идэвхжүүлэх/хаах
  - [ ] Хосолсон устгах (cascade) баталгаажуулалт
- **Эрхэд үзүүлэх нөлөө:** Мод/Миний = бүгд; Тайлан = бүгд (scope: `hr:read` / `okr:manage(:unit)` / self); Мөчлөг = `okr:manage`. Шинэ эрх үгүй. `/okr/manage` одоо `requirePermission` + redirect `/forbidden` — шинэ tab-д `PermissionGate` + сервер action шалгалт хэвээр.
- **URL-д үзүүлэх нөлөө:** Redirect `/okr/my` → `/okr?tab=my`, `/okr/report` → `/okr?tab=report`, `/okr/manage` → `/okr?tab=cycles`. Кодын лавлагаа: `/okr/my` 9, `/okr/manage` 3, `/okr` (prefix) 23 цэг. Notify link: хамаарахгүй (okr-д notify байхгүй — FEATURE_MAP "мэдэгдэл дутуу").
- **Эрсдэл:** `OkrTreeView` 390 мөр + `OkrDialogs` 427 — tab бүрд mount хийхэд state алдагдах. Тодорхойгүй: okr код runtime-д туршаагүй (баримтад "зөвхөн код уншсан") — нэгтгэхээс өмнө баталгаажуулах.
- **Ач холбогдол:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-28, PC-06-тай зөрчил.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-08 — KPI: `/kpi` + `/kpi/report` + `/kpi/manage` → `/kpi` (tab)

- **Хуудсууд:** `/kpi` (Миний KPI), `/kpi/report` (page 16 мөр), `/kpi/manage` (31 + 484 `KpiManageClient`).
- **Шалтгаан:** `kpi/report/page.tsx` 16 мөр — хэт бага агуулга; 3 цэг (Миний KPI, KPI тайлан, KPI тохиргоо) нэг модулийн; мөчлөг сонгогч давтагдана.
- **Шийдэл:** `/kpi` tab: **Миний KPI | Тайлан | Тохиргоо** (`kpi:manage`).
- **Шалгах жагсаалт:**
  - [ ] Миний KPI: нийт биелэлт, KPI карт (зорилт, бодит, %, жин, progress), мөчлөг сонгох
  - [ ] Тайлан: хүрээ (scope), ажилтны тоо, дундаж, зэрэглэлийн chart, ажилтны жагсаалт, мөчлөг сонгох
  - [ ] Тохиргоо: тодорхойлолтын хүснэгт/карт, шинэ, засах, идэвх toggle, manual утга оруулах
- **Эрхэд үзүүлэх нөлөө:** Миний = бүгд; Тайлан = `hr:read`/`hr:read:unit`/`kpi:manage` (одоо хуудас gate-гүй, зөвхөн цэсэнд; tab-ын харагдац + сервер scope хэвээр — **page gate нэмэх нь аудитын тусдаа асуудал**); Тохиргоо = `kpi:manage`.
- **URL-д үзүүлэх нөлөө:** Redirect `/kpi/report` → `/kpi?tab=report`, `/kpi/manage` → `/kpi?tab=manage`. Кодын лавлагаа: `/kpi/manage` 3, `/kpi` 7 цэг. Notify link хамаарахгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Дунд. **Хэмжээ:** S. **Хамаарал:** PC-28, PC-06-тай зөрчил.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-09 — Үнэлгээ: `/evaluations` + `/evaluations/dashboard` + `/my-evaluations`

- **Хуудсууд:** `/evaluations` (page 165 мөр), `/evaluations/dashboard` (52 + 386 компонент), `/my-evaluations` (286 мөр page).
- **Шалтгаан:** Ижил `performance_evaluations` өгөгдлийн 3 харагдац; `/evaluations` нь эрхгүй хэрэглэгчид хоосон жагсаалт харуулдаг (FORBIDDEN залгидаг, `evaluations/page.tsx:31`) — ажилтан "Гүйцэтгэлийн үнэлгээ" (хоосон) ба "Миний үнэлгээ"-г зэрэг харна. `/my-evaluations`-д 286 мөр page-д логик төвлөрсөн.
- **Шийдэл:** `/evaluations` tab: **Миний | Жагсаалт (manage) | Тайлан (manage)**. Ажилтанд зөвхөн "Миний"; менежерт 3. `/evaluations/[id]` хэвээр.
- **Шалгах жагсаалт:**
  - [ ] Жагсаалт: ажилтан, мөчлөг, төлөв, "Эхлүүлэх" (`getActiveEmployeesForEval`)
  - [ ] Статистик: 6 карт, trend line, тархалтын bar, шилдэг/анхаарал
  - [ ] Миний: хураангуй карт, trend, түүхийн жагсаалт, дэлгэрэнгүй рүү
  - [ ] `evaluation:manage(:unit)` scope (`getUnitScopeIds`)
  - [ ] Мэдэгдлийн link `/evaluations/{id}` (3 цэг) хэвээр
- **Эрхэд үзүүлэх нөлөө:** Жагсаалт/Тайлан = `evaluation:manage(:unit)`; Миний = бүгд. "Эрхгүйд хоосон жагсаалт" алга болно (сайжрал).
- **URL-д үзүүлэх нөлөө:** Redirect `/evaluations/dashboard` → `/evaluations?tab=report`, `/my-evaluations` → `/evaluations?tab=mine`. Кодын лавлагаа: тус бүр 0 (зөвхөн sidebar). Notify link `/evaluations/{id}` (3) — **өөрчлөгдөхгүй**.
- **Эрсдэл:** Бага. `/evaluations/360/*` нь prefix-ээрээ `/evaluations`-ийн дор — sidebar `startsWith` active шалгалтад давхцах эрсдэл (platform #11, #23 төстэй).
- **Ач холбогдол:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-10, PC-28.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-10 — 360° санал: `/evaluations/360` + `/evaluations/360/my` + үр дүнд орох зам

- **Хуудсууд:** `/evaluations/360` (мөчлөгийн жагсаалт/үүсгэх), `/evaluations/360/my`, `/evaluations/360/[id]` (468 мөр `ReviewCycleDetailClient`), `/evaluations/360/review/[assignmentId]`, `/evaluations/360/result/[subjectId]`.
- **Шалтгаан:** Sidebar-д 2 цэг ("360° санал" — менежер, "Миний үнэлэх санал" — бүгд); subject-ийн өөрийн үр дүнд UI-аас орох зам **байхгүй** (`result/[subjectId]` зөвхөн мөчлөгийн дэлгэрэнгүйн "Үр дүн" товчоор — FEATURE_MAP §5.4).
- **Шийдэл:** `/evaluations/360` tab: **Миний үнэлэх | Мөчлөгүүд (manage)** + "Миний үр дүн" холбоос. Хуудас хасахаас илүү замын цоорхой нөхөх нь үнэ цэнэтэй.
- **Шалгах жагсаалт:**
  - [ ] Мөчлөг үүсгэх/жагсаалт (`review:manage(:unit)`, `resolveReviewScope`)
  - [ ] Надад томилогдсон (pending/дууссан), `review/[assignmentId]` руу орох
  - [ ] Мөчлөгийн дэлгэрэнгүй: subject/үнэлэгч, start/close
  - [ ] Үр дүн (нэргүй тайлан anonymity хэвээр)
  - [ ] Notify link `/evaluations/360/my` (2 цэг)
- **Эрхэд үзүүлэх нөлөө:** Мөчлөг = `review:manage(:unit)`; Миний = бүгд.
- **URL-д үзүүлэх нөлөө:** Redirect `/evaluations/360/my` → `/evaluations/360?tab=my`. **Notify link `/evaluations/360/my` (2 цэг) нөлөөлнө** — redirect заавал. Кодын лавлагаа: `/evaluations/360/my` 5 цэг.
- **Эрсдэл:** Субъектэд өөрийн үр дүнг харуулах бодлого (anonymity) — Тодорхойгүй (BUSINESS_RULES-д шалгах).
- **Ач холбогдол:** Дунд. **Хэмжээ:** S. **Хамаарал:** PC-09 (prefix).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-11 — Даалгавар: `/tasks/my` + `/tasks/assigned` + `/tasks/unit` → `/tasks` (tab)

- **Хуудсууд:** `/tasks/my` (`MyTasksTabs`, 4 tab), `/tasks/assigned` (`AssignedTasksTabs`, 3 tab), `/tasks/unit` (`UnitTasksTabs`, 3 tab + Статистик), `/tasks/new`, `/tasks/[id]`.
- **Шалтгаан (нотолгоо):** 3 жагсаалт ижил `tasks` хүснэгтийг 3 өнцгөөс (надад / миний өгсөн / нэгжийн) харуулж, тус бүр төлөвийн tab-тай (Идэвхтэй/Илгээсэн/Хянах/Хаагдсан/Цуцлагдсан). Sidebar-д 3 цэг. **"Даалгавар өгөх" товч зөвхөн `/tasks/assigned`-д** (`tasks/assigned/page.tsx:20`) — `/tasks/unit`-д байхгүй. `/tasks/[id]?from=unit` (`UnitTasksTabs.tsx:77`) = эх хуудсыг query-ээр дамжуулах нь урсгал салаалсны шинж. `/tasks/assigned` цэс `tasks:assign` шаарддаг ч route бүгдэд нээлттэй (FEATURE_MAP §5.3).
- **Шийдэл:** `/tasks` нэг хуудас: scope tab **Надад | Миний өгсөн (`tasks:assign`) | Нэгж (`tasks:assign`)**, доторх төлөвийн шүүлт; "Даалгавар өгөх" товч бүх scope-д. `?from=` хэрэггүй болно.
- **Шалгах жагсаалт:**
  - [ ] Надад: 4 төлөв (Идэвхтэй/Илгээсэн/Хаагдсан/Цуцлагдсан), хайлт, priority, хэтэрсэн шүүлт; карт: гарчиг, тайлбар, хугацаа, зэрэг, статус, од, өгөгч
  - [ ] Миний өгсөн: 3 төлөв (Идэвхтэй/Хянах/Хаагдсан), batch задлах, шүүлт
  - [ ] Нэгж: 3 төлөв + "Статистик", `isWide` scope логик, шүүлт
  - [ ] "Даалгавар өгөх" товч (`tasks:assign`)
  - [ ] Notify link `/tasks/{id}` (9 цэг) хэвээр
- **Эрхэд үзүүлэх нөлөө:** Надад = бүгд; Өгсөн/Нэгж = `tasks:assign` (одоо `/tasks/unit` try/catch → `/forbidden`; `/tasks/assigned` gate-гүй — шинэ tab-д зөв gate).
- **URL-д үзүүлэх нөлөө:** Redirect `/tasks/my` → `/tasks`, `/tasks/assigned` → `/tasks?scope=assigned`, `/tasks/unit` → `/tasks?scope=unit`. Кодын лавлагаа: `/tasks/my` 8, `/tasks/assigned` 9, `/tasks/unit` 7 цэг (ихэнх `revalidatePath`, `from=`). Notify link `/tasks/{id}` (9) — **өөрчлөгдөхгүй**.
- **Эрсдэл:** Дунд — `tasks/[id]` page 432 мөр (SP-03), 3 жагсаалтын client state нэг bundle; "Статистик" tab доторх tab.
- **Ач холбогдол:** Өндөр (өдөр тутмын гол модуль). **Хэмжээ:** M. **Хамаарал:** PC-12; PC-28-тай зөрчил.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-12 — Даалгавар өгөх форм: `/tasks/new` → drawer

- **Хуудас:** `/tasks/new` (page 29 + `NewTaskForm` 322 мөр; 3 `FormField` + хэрэглэгч сонголт, "бүгдийг сонгох", файл хавсралт).
- **Шалтгаан:** Хэрэглэгч үүсгээд жагсаалт руу буцдаг (жагсаалт → форм → жагсаалт). Dialog/sheet-ийн precedent: `src/app/(app)/(guarded)` доор 15+ route бүлэг dialog ашигладаг (`hr/[id]` 6 файл, `files` 6, `okr` 3, `quiz/bank` 2 …).
- **Шийдэл:** `Sheet` (drawer) — `/tasks` дээр товч дарахад; `?new=1`-ээр шууд нээх.
- **Шалгах жагсаалт:** [ ] гарчиг, тайлбар (`description` форм дээр одоо орхигдсон — tasks баримт), [ ] олон хэрэглэгч + "бүгдийг сонгох" + хайлт (U-06), [ ] priority, due_date, [ ] файл хавсралт, [ ] `getAssignableUsers` scope, [ ] амжилтын toast + жагсаалт refresh, [ ] `tasks:assign` gate.
- **Эрхэд үзүүлэх нөлөө:** `tasks:assign` хэвээр.
- **URL-д үзүүлэх нөлөө:** Redirect `/tasks/new` → `/tasks?new=1`. Кодын лавлагаа: Тодорхойгүй (тусад нь тоолоогүй). Notify link хамаарахгүй.
- **Эрсдэл:** Файл upload (`bodySizeLimit: 6mb`) drawer-д ижил; жижиг дэлгэц дээр урт форм.
- **Ач холбогдол:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-11-тэй зэрэг.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-13 — Хурал: `/meetings` + `/meetings/dashboard`

- **Хуудсууд:** `/meetings` (page 161 мөр), `/meetings/dashboard` (77 + 6 компонент: MeetingDashFilters, MeetingMetricCards, StatusPieChart, ScoreDistChart, MonthlyTrendChart, TopPerformersTable).
- **Шалтгаан:** Тайлан нь жагсаалтын өгөгдлийн нэгтгэл; sidebar-д 2 цэг.
- **Шийдэл:** `/meetings` tab: **Хурлууд | Тайлан** (`meeting:manage` ∥ `meeting:evaluate`).
- **Шалгах жагсаалт:** [ ] Менежер бүх хурал, бусад зөвхөн өөрийнх, [ ] "Шинэ хурал" (`meeting:manage`), [ ] Тайлан шүүлт (огноо), график/карт, шилдэг гүйцэтгэгчид, [ ] `meeting_score` (KPI) өөрчлөгдөхгүй.
- **Эрхэд үзүүлэх нөлөө:** Тайлан = `meeting:manage` ∥ `meeting:evaluate`.
- **URL-д үзүүлэх нөлөө:** Redirect `/meetings/dashboard` → `/meetings?tab=report`; кодын лавлагаа 1. Notify link `/meetings/{id}` (9), `/meetings` (1) — **өөрчлөгдөхгүй**.
- **Эрсдэл:** Бага. **Ач холбогдол:** Бага. **Хэмжээ:** S. **Хамаарал:** PC-14.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-14 — Хурал үүсгэх: `/meetings/new` → dialog

- **Хуудас:** `/meetings/new` (page 25 + `NewMeetingForm` 125 мөр: гарчиг, огноо, дугаар, тэмдэглэл).
- **Шалтгаан:** Жижиг форм (4 талбар); `EditMeetingDialog` аль хэдийн dialog хэлбэрээр (`meetings/[id]/_components/EditMeetingDialog.tsx`) → үүсгэх ба засах өөр хэлбэртэй.
- **Шийдэл:** Нэг `MeetingFormDialog` (create/edit); амжилттай бол `/meetings/[id]` руу.
- **Шалгах жагсаалт:** [ ] title/meeting_date/meeting_no/note Zod, [ ] `meeting:manage` gate, [ ] үүссэний дараа `/meetings/[id]` руу, [ ] breadcrumb.
- **Эрхэд үзүүлэх нөлөө:** `meeting:manage` хэвээр.
- **URL-д үзүүлэх нөлөө:** Redirect `/meetings/new` → `/meetings?new=1`; кодын лавлагаа `href="/meetings/new"` 1 (`meetings/page.tsx:34`). Notify link хамаарахгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Бага. **Хэмжээ:** S. **Хамаарал:** PC-13, PC-21 (нэг `FormDialog` загвар).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-15 — Амралт: `/leave` + `/leave/requests` + `/leave/calendar` + `/leave/balances` → `/leave` (tab)

- **Хуудсууд:** `/leave` (өөрийн эрх + хүсэлтүүд, `LeavePageClient`, `RequestLeaveDialog`), `/leave/requests` (page 33 + 558 мөр `LeaveRequestsTable`), `/leave/calendar` (37 + 659 `LeaveCalendarClient`), `/leave/balances` (28 + 538).
- **Шалтгаан (нотолгоо):** Нэг өгөгдөл (`leave_requests`, эрх/үлдэгдэл) 4 өнцөг; sidebar-д 6 "амралт" цэг (хамгийн их цэгтэй модуль, `ХҮНИЙ НӨӨЦ` бүлгийн 12 цэгийн 6). **Sidebar эрх ≠ хуудасны эрх:** `/leave/calendar`, `/leave/balances` sidebar-д `hr:read` ∥ `leave:read:unit` ч хуудас бодитоор `hr:read` шаарддаг — `access-matrix.json`-д `manager.a`-д энэ хоёр `forbidden` (cross: `leave:read:unit` хэрэглэгчид цэс харагдаад `/forbidden` руу орно). Нэгтгэхэд tab-ын эрх нэг газар тодорхойлогдож зөрөөг засна.
- **Шийдэл:** `/leave` tab: **Миний амралт | Хүсэлтүүд (`hr:write`) | Календарь | Үлдэгдэл**. Амралт хүсэх dialog (`RequestLeaveDialog`) хэвээр. Календарь/Үлдэгдэл-ийн нэгжийн шүүлт нэг компонент.
- **Шалгах жагсаалт:**
  - [ ] `/leave`: өөрийн эрхийн карт (`LeaveEntitlementCard`), хүсэлтүүд, хүсэх dialog (`ConflictWarning` давхцлын анхааруулга), цуцлах
  - [ ] `/leave/requests`: бүх хүсэлт, батлах/татгалзах/цуцлах, жил бүрийн баярын preview
  - [ ] `/leave/calendar`: сарын timeline, жилийн bar chart, давхцлын тэмдэг, сар/нэгж солих, төрөл шүүх
  - [ ] `/leave/balances`: идэвхтэй ажилтны эрх/үлдэгдэл, нэгж шүүлт, шууд олгох
  - [ ] `leave-guard` (`activeProfileFilter`), автомат буцалт (`checkLeaveReturns`) өөрчлөгдөхгүй
  - [ ] Sidebar badge (`/hr/change-requests`) энд хамаарахгүй; одоогийн `/leave/requests` badge байхгүй
- **Эрхэд үзүүлэх нөлөө:** Миний = бүгд; Хүсэлтүүд = `hr:write`; Календарь/Үлдэгдэл = `hr:read` ∥ `leave:read:unit` — **энэ нэгтгэлд page gate-ийг sidebar-тай нийцүүлэх** (одоо `leave:read:unit`-тэй хэрэглэгчид ажиллахгүй, leave #3). Эрх шинээр нэмэхгүй.
- **URL-д үзүүлэх нөлөө:** Redirect `/leave/requests` → `/leave?tab=requests`, `/leave/calendar` → `/leave?tab=calendar`, `/leave/balances` → `/leave?tab=balances`. Кодын лавлагаа: `/leave` (prefix) 22 цэг (ихэнх `revalidatePath("/leave")`, notify), дэд route 0. **Notify link `/leave` (4 цэг) — өөрчлөгдөхгүй.**
- **Эрсдэл:** Дунд — календарь 659 мөр + хүснэгт 558 мөр нэг хуудсанд → lazy tab (динамик импорт). U-08 (чөлөөтэй жагсаалтад орлон ажиллагч нэр) энэ хуудсанд нөлөөлнө.
- **Ач холбогдол:** Өндөр. **Хэмжээ:** M. **Хамаарал:** PC-16, PC-28-тай зөрчил (Ээлжийн амралт).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-16 — Амралтын тохиргоо: `/leave/rules` + `/leave/holidays` → `/leave` "Тохиргоо" tab

- **Хуудсууд:** `/leave/rules` (page 38 + 307 мөр, нэгж сонгох, max тоо, хос), `/leave/holidays` (49 + 363, жилийн баярын жагсаалт сараар).
- **Шалтгаан:** Хоёулаа жижиг тохиргооны CRUD, нэг модулийн; эрх өөр (`leave:manage(:unit)` vs `hr:write`) тул нэг хуудас нэг эрхээр гүйцэхгүй — tab-аар тус бүрийн gate хадгална.
- **Шийдэл:** `/leave` tab-д "Тохиргоо" (дотор нь "Дүрэм | Баяр") — эсвэл PC-15 батлагдаагүй бол `/leave/settings` дор 2 tab.
- **Шалгах жагсаалт:** [ ] Дүрэм: нэгж сонгох, max тоо хадгалах/нэмэх/устгах, хос давхцлын дүрэм; [ ] Баяр: жилээр, сараар бүлэглэсэн, нэмэх/засах/устгах; [ ] super-admin баяр нэмэх (leave #1 одоо ажиллахгүй — нэгтгэхэд засах шаардлагагүй, анхаар); [ ] org үүсэхэд баяр seed (`organizations.ts`).
- **Эрхэд үзүүлэх нөлөө:** Дүрэм = `leave:manage` ∥ `:unit`; Баяр = `hr:write`.
- **URL-д үзүүлэх нөлөө:** Redirect `/leave/rules` → `/leave?tab=settings&s=rules`, `/leave/holidays` → `…&s=holidays`. Кодын лавлагаа: rules 5, holidays 2. Notify link хамаарахгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Дунд. **Хэмжээ:** S. **Хамаарал:** PC-15 (хамт), PC-06-тай зөрчил.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-17 — Цагийн хуваарь: `/work-schedule` + `/work-schedule/positions` + `/work-schedule/monthly` + `/work-schedule/report` → `/work-schedule` (tab)

- **Хуудсууд:** `/work-schedule` (цагийн төрөл CRUD), `/work-schedule/positions` (албан тушаал ↔ default ээлж), `/monthly` (page 39 + 1148 мөр: `MonthlyScheduleClient` 516 + `ScheduleMatrix` 513), `/report` (30 + 758; 2 tab "monthly | matrix", `ScheduleReportTabs`). Бүгд `schedule:manage`. Мөн `/my-schedule`.
- **Шалтгаан:** Sidebar-д 4 цэг нэг эрхтэй; **нэр төөрөлдүүлнэ:** "Албан тушаалын тохиргоо" (`/work-schedule/positions`) ба "Албан тушаалууд" (`/positions`) — хоёр өөр хуудас; `/work-schedule/report` өөрөө дотроо 2 tab (tab доторх tab болно).
- **Шийдэл:** `/work-schedule` tab: **Сарын хуваарь | Цагийн төрөл | Албан тушаалаар | Тайлан**. Анхаар: Сарын хуваарь (өдөр тутмын гол ажил) нь default tab; цагийн төрөл (бага засдаг) нь хоёрдогч.
- **Шалгах жагсаалт:** [ ] Цагийн төрөл CRUD; [ ] Албан тушаал ↔ default ээлж; [ ] Сарын матриц + Excel экспорт ("Зураг татах" товч — U-14 алдаатай; нэгтгэхэд засах шаардлагагүй, анхаар); [ ] Нэгтгэл тайлан 2 tab (monthly/matrix), нэгж шүүлт (work-schedule #2 буруу); [ ] "Амралт (хуваарийн)" нүдийг оноох (work-schedule #1 дутуу); [ ] `/my-schedule` өөрчлөгдөхгүй.
- **Эрхэд үзүүлэх нөлөө:** Бүгд `schedule:manage` — өөрчлөлтгүй.
- **URL-д үзүүлэх нөлөө:** Redirect `/work-schedule/positions|monthly|report` → `/work-schedule?tab=…`. Кодын лавлагаа: `/work-schedule` (prefix) 6, `/positions` 1. Notify link хамаарахгүй. `/hr/[id]` "Цагийн хуваарь" tab (`EmployeeShiftTab`) тусдаа — өөрчлөгдөхгүй.
- **Эрсдэл:** Дунд — `ScheduleMatrix` өргөн матриц нэг tab-д; `/monthly` URL-ийг гар/маркерт хадгалсан хэрэглэгч. **Ач холбогдол:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-22 (нэр давхцал), PC-06.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-18 — HR: `/hr` + `/hr/dashboard` + `/hr/children` + `/hr/change-requests` → `/hr` (tab)

- **Хуудсууд:** `/hr` (page 32 + `EmployeesTable` + 866 мөр), `/hr/dashboard` (180 + 16 компонент, 2157 мөр), `/hr/children` (325 мөр page + 221), `/hr/change-requests` (22 + 383 `ChangeRequestsTable`, sidebar badge).
- **Шалтгаан (нотолгоо):** `/hr/dashboard` ↔ `/hr/children` бие биеийн холбоос (`hr/dashboard/page.tsx:74`, `hr/children/page.tsx:92`) — "2 хуудас, нэг дэд-цэс" шинж; `/hr/children` (page 325 мөр) нь HR дашбоардын өгөгдлийн ангилал. `ХҮНИЙ НӨӨЦ` бүлэгт 4 HR цэг + 6 амралт + 2 хувийн (Миний хуваарь, Миний профайл) = 12. Өөрчлөлтийн хүсэлт нь `hr:write` — ажилтны жагсаалтын "хүлээгдэж буй" контекст.
- **Шийдэл:** `/hr` tab: **Ажилчид | Дашбоард | Хүүхдийн бүртгэл | Өөрчлөлтийн хүсэлт (badge)**. U-05-ийн нэмэлт tab-ууд (профайлгүй, нэгжгүй) энэ жагсаалтын шүүлт/tab болох боломжтой.
- **Шалгах жагсаалт:**
  - [ ] Ажилчид: DataTable (мобайл карт), төлөв/нэгж шүүлт, идэвхжүүлэх toggle (ConfirmDialog), "Шинэ ажилтан" (`hr:write`) (`archived` шүүлт алдаатай — hr §15 №9)
  - [ ] Дашбоард: шүүлт (нэгж, хүйс, огноо), MetricCards, хүйс/нас/боловсрол/хэл/чадамж/стаж/албан тушаал/нэгж график, тэтгэврийн анхааруулга, чөлөө, чадвар алдалт (`hr:write`), skeleton
  - [ ] Хүүхдийн бүртгэл: нэгжийн шүүлт, 16-аас доош/дээш хүснэгт + насны график, топ ажилтнууд, Excel экспорт (`/api/hr/children/export`)
  - [ ] Өөрчлөлтийн хүсэлт: diff, батлах, татгалзах (шалтгаан заавал), sidebar badge (`/hr/change-requests`)
  - [ ] Эрх: `hr:read(:unit)`, `children:read:unit`, `hr:write`
- **Эрхэд үзүүлэх нөлөө:** Tab бүрийн эрх хэвээр (Ажилчид/Дашбоард = `hr:read(:unit)`; Хүүхэд = `hr:read` ∥ `children:read:unit`; Хүсэлт = `hr:write`). Sidebar `/hr/change-requests` badge → tab-ийн badge болгож шилжүүлэх.
- **URL-д үзүүлэх нөлөө:** Redirect `/hr/dashboard` → `/hr?tab=dashboard`, `/hr/children` → `/hr?tab=children`, `/hr/change-requests` → `/hr?tab=requests`. **Notify link `/hr/change-requests` (2 цэг) нөлөөлнө** — redirect заавал; `/hr` (1) хэвээр. Кодын лавлагаа: `/hr/dashboard` 2, `/hr/children` 3, `/hr/change-requests` 3 (дотор нь sidebar badge, Excel `/api/hr/children/export` — API route өөрчлөгдөхгүй).
- **Эрсдэл:** Дунд — дашбоард 16 компонент + ажилчдын хүснэгт нэг route; chart-ыг lazy. Dashboard-н шүүлтүүд URL query (`useSearchParams` ашигладаг — `EducationBarChart`) `?tab=`-тай зөрчилдөхгүй эсэхийг шалгах.
- **Ач холбогдол:** Өндөр. **Хэмжээ:** M. **Хамаарал:** PC-20 (U-05), PC-19.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-19 — Ажилтан засах: `/hr/[id]/edit` → `/hr/[id]` дотор (Sheet)

- **Хуудсууд:** `/hr/[id]/edit` (page 22 + `EmployeeForm` 532 мөр, 25 `FormField`), `/hr/new` (17 мөр, ижил `EmployeeForm`), `/hr/[id]` (page 210).
- **Шалтгаан:** `EmployeeForm` нь `/hr/new` ба `/hr/[id]/edit` хоёрт ижил; `/hr/[id]`-ийн "Үндсэн" tab нь уншдаг, засахад тусдаа route. Харин **25 талбар** (Sheet-д хэт том) → **сонголт өөр: `/hr/new` хуудас хэвээр, зөвхөн `/hr/[id]/edit`-ийг `/hr/[id]`-ийн "Үндсэн" tab доторх засах горим** болгох.
- **Шийдэл:** "Үндсэн" tab дотор `?edit=1` горим (талбарууд идэвхжинэ) — эсвэл татгалзаж үлдээх. **Санал: татгалз/хойшлуул** (хэмжээ M, ашиг Бага; PC-20-ийн шийдвэрээс хамаарна).
- **Шалгах жагсаалт:** [ ] 25 талбар (Монгол/Гадаад хоёртын switch, регистр parse → төрсөн огноо/хүйс), [ ] `profileStatus` сонголт (active/archive), [ ] `/users` дам засвар (foreign-citizen санах), [ ] `hr:write` gate, [ ] зураг upload (`PhotoUploadButton` `/hr/[id]`-д).
- **Эрх:** `hr:write`. **URL:** Redirect `/hr/[id]/edit` → `/hr/[id]?edit=1` (dynamic redirect, `next.config` `:id` pattern). Notify link `/my-profile` (37 цэг) хамаарахгүй. Кодын лавлагаа: `EmployeesTable.tsx:151` `href=/hr/${id}/edit`.
- **Эрсдэл:** Дунд (`hr/[id]` page аль хэдийн ~21 query-г `Promise.all`-д дууддаг — SP-01). **Ач холбогдол:** Бага. **Хэмжээ:** M. **Хамаарал:** SP-01.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-20 — Хэрэглэгч (`/users`) ↔ Ажилтан (`/hr`) давхцал (ШИЙДВЭР шаардсан)

- **Хуудсууд:** `/users` (`users:list`), `/users/new`, `/users/[id]/edit` (page 84 + 860 мөр: `AssignmentsSection` 418, `UserRolesSection`, `PasswordResetSection`; `UserForm` 382 мөр/10 талбар) ↔ `/hr`, `/hr/new`, `/hr/[id]` (`EmployeeForm` 25 талбар, `EmploymentTab` 1939 мөр "Томилгоо").
- **Шалтгаан (нотолгоо):**
  - **Хүн үүсгэх 2 зам:** `/hr/new` → `users` + `employee_profiles` (`server/actions/employees.ts:249,276`); `/users/new` → зөвхөн `users` (`users.ts:230`). Үр дүн: "профайлгүй хэрэглэгч" — U-05(а) яг үүнийг хүссэн.
  - **Нэгж/албан тушаалд оноох 2 зам:** `/users/[id]/edit` `AssignmentsSection` (`assignments.ts`) ба `/hr/[id]` `EmploymentTab` "Томилгоо" (`employee-employment.ts:395-396` `userOrgUnits` бичнэ) — хоёулаа `user_org_units`-д бичнэ.
  - **Хоёр жагсаалт:** `/users` ба `/hr` — ижил хүмүүс; `/users` sidebar "УДИРДЛАГА", `/hr` "ХҮНИЙ НӨӨЦ".
  - `/users/new`, `/units/types` нь эрх шалгахгүй (SEC-003, `access-matrix.json`: `emp1.a` 200).
- **Шийдлийн сонголтууд:**
  - **A (бага эрсдэл, санал):** Хоёуланг хэвээр, гэхдээ `/hr`-д U-05 tab-ууд ("Профайлгүй", "Нэгж сонгоогүй") нэмж, `/users/new`-ийг "нэвтрэх эрхтэй, профайлгүй" (service account) гэж тодорхойлж, `/users/[id]/edit`-ийн "Томилгоо" хэсгийг уншдаг болгож `/hr/[id]` руу холбоос өгнө.
  - **B:** `/users/new` → `/hr/new` руу нэгтгэх (нэвтрэх эрх = `/hr/new`-ийн хэсэг), `/users` = "Нэвтрэх эрх ба дүр" (зөвхөн роль/нууц үг/идэвхгүйжүүлэх), томилгоо = зөвхөн `/hr`.
  - **C:** `/users` бүрэн устгаж `/hr` болгох (XL; super-admin/service account Тодорхойгүй).
- **Шалгах жагсаалт (B/C-д):** [ ] Хэрэглэгч үүсгэх (нууц үг, анхны нууц үг шаардлага), [ ] `users:create/update/list` эрх, [ ] нууц үг reset (`resetUserPassword`), [ ] идэвхгүйжүүлэх (`toggleUserActive`), [ ] роль оноох (`UserRolesSection`, UI gate-гүй), [ ] нэгж/албан тушаал оноох (`AssignmentsSection`), [ ] super-admin (org_id NULL) хэрэглэгч, [ ] `is_foreign` Монгол/Гадаад.
- **Эрхэд үзүүлэх нөлөө:** `users:*` ба `hr:*` эрх өөр; B/C-д үүрэг бүрт эрхийн дахин зураглал хэрэгтэй — Тодорхойгүй (`BUSINESS_RULES` дахь "хэн хэрэглэгч үүсгэх" дүрэм шалгах).
- **URL-д үзүүлэх нөлөө:** B/C-д redirect `/users/new` → `/hr/new`, `/users/[id]/edit` → `/hr/[id]`. Notify link: `/my-profile`, `/hr` — хамаарахгүй. Кодын лавлагаа: `/users` Тодорхойгүй.
- **Эрсдэл:** Өндөр (cross-tenant FK, roles/assignments логик, нууц үг). **Ач холбогдол:** Өндөр. **Хэмжээ:** A=M, B=L, C=XL. **Хамаарал:** PC-18, PC-19.
- Шийдвэр: ☐ A ☐ B ☐ C ☐ Татгалзах

### PC-21 — Бүтцийн жижиг CRUD форм хуудсууд → dialog

- **Хуудсууд (8):** `/positions/new`, `/positions/[id]/edit` (`PositionForm` 187 мөр, 5 талбар); `/units/types/new`, `/units/types/[id]/edit` (`UnitTypeForm` 153, 3 талбар); `/units/new`, `/units/[id]/edit` (`OrgUnitForm` 199, 5 талбар); `/organizations/new`, `/organizations/[id]/edit` (`OrganizationForm` 221, 4 талбар + лого/брэнд өнгө).
- **Шалтгаан:** Бүгд "жагсаалт → `/new` → `router.push(list)`" (`PositionForm.tsx:108,180`); 3–5 талбартай жижиг формууд. Бусад модуль (quiz/bank `QuestionFormDialog` 290, crossword/wordsearch bank, okr, hr/[id]) аль хэдийн dialog ашигладаг — **нэг төрлийн CRUD-д хоёр хэв маяг**. CLAUDE.md "Reuse one consistent CRUD pattern (table + form + actions)".
- **Шийдэл:** Нэг shared `FormDialog` (components/shared) — жагсаалт дээрээс нээгдэнэ. `roles` (permission матриц, 221 мөр) ба `users` (10 талбар + 3 section) энэ саналд **ордоггүй**.
- **Шалгах жагсаалт:** (талбар бүр хуучин формтой 1:1)
  - [ ] Албан тушаал: нэр, тайлбар, … 5 талбар; `positions:create/update`; (U-09: төрөл, ажилтны тоо — нэмэх боломж)
  - [ ] Нэгжийн төрөл: нэр, … 3 талбар; `unit-types:*`
  - [ ] Нэгж: нэр, код, төрөл, parent (мод), эрэмбэ; `units:*`; `slugify` кирилл нэр (org-structure §7 алдаа)
  - [ ] Байгууллага: нэр, регистр, ангилал (ажлын түүх тооцоо), брэнд өнгө, лого; `organizations:*`; зөвхөн super-admin үүсгэнэ
  - [ ] Zod алдаа → талбарын алдаа (`zodFieldErrors`), toast, жагсаалт refresh
  - [ ] Breadcrumb алдагдана (dialog) — хэрэггүй
- **Эрхэд үзүүлэх нөлөө:** Өөрчлөлтгүй. Бонус: `/positions/new`, `/units/new` г.м. 500 өгдөг guard-гүй хуудсууд (AUDIT_REPORT HTTP 500 жагсаалт) алга болно.
- **URL-д үзүүлэх нөлөө:** Redirect `/positions/new` → `/positions?new=1`, `/positions/[id]/edit` → `/positions?edit=[id]` гэх мэт (8 redirect, дэд тохиргоо). Кодын лавлагаа: `/positions` 11, `/units` 23, `/units/types` 7, `/organizations` 11 цэг. Notify link хамаарахгүй.
- **Эрсдэл:** Бага/Дунд — `OrgUnitForm`-ийн parent сонголт мод dialog-д; зарим `edit` page ачаалалт (`units/[id]/edit` 55 мөр) серверт өгөгдөл урьдчилж татдаг.
- **Ач холбогдол:** Дунд. **Хэмжээ:** L. **Хамаарал:** PC-22, PC-14 (нэг `FormDialog`).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-22 — "Бүтэц" hub: `/units` + `/units/types` + `/positions`

- **Хуудсууд:** `/units` (page 96, мод), `/units/types` (73 + 402), `/positions` (32 + 424). `/organizations` (super-admin) тусдаа.
- **Шалтгаан:** Нэгж, нэгжийн төрөл, албан тушаал — нэг "Байгууллагын бүтэц" ойлголт; `/units/types` sidebar-д **байхгүй** (`/units` дахь товчоор), `/positions` sidebar-д өөр. `/units/types` нь эрх шалгахгүй (SEC-003: `requireSession` л байдаг).
- **Шийдэл:** `/units` tab: **Нэгжүүд | Нэгжийн төрөл | Албан тушаал**; sidebar-ын "Албан тушаалууд" цэг хасагдана (−1).
- **Шалгах жагсаалт:** [ ] Нэгжийн мод (hierarchy, эрэмбэ, идэвх), [ ] Нэгжийн төрлийн жагсаалт + нэмэх/засах (PC-21), [ ] Албан тушаалын жагсаалт (DataTable), [ ] `units:list`, `unit-types:list`, `positions:list` тус бүрийн gate, [ ] "Нэгжийн төрлүүд" товч алга болж tab болно.
- **Эрхэд үзүүлэх нөлөө:** Tab бүр өөрийн `*:list`. **`/units/types`-д эрх нэмэх (SEC-003 засвар) энэ нэгтгэлтэй хамт хийх нь зохимжтой.**
- **URL-д үзүүлэх нөлөө:** Redirect `/units/types` → `/units?tab=types`, `/positions` → `/units?tab=positions`. Кодын лавлагаа дээрх тоо. Notify link хамаарахгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Дунд. **Хэмжээ:** M. **Хамаарал:** PC-21, PC-17 (нэрийн давхцал), SEC-003.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-23 — Зарлал: `/announcements` + `/announcements/manage`

- **Хуудсууд:** `/announcements` (page 93, миний зарлал: pinned + бусад), `/announcements/manage` (page 186 мөр — хүснэгтэнд шууд логик: Гарчиг, Хүлээн авагч, Огноо, Уншсан, Үйлдэл), `/announcements/new`, `/announcements/[id]`, `/announcements/[id]/edit`.
- **Шалтгаан:** Хоёр жагсаалт; "Удирдах" нь `/announcements`-ийн товчоор орох (`announcement:manage`); manage хуудас 186 мөр page-д шууд хүснэгт (компонентгүй).
- **Шийдэл:** `/announcements` tab: **Миний зарлал | Удирдах (`announcement:manage`)**; архивын харагдац (одоо UI байхгүй) энэ tab-ын шүүлт болгож нэмж болно. `new`/`edit` нь rich text editor (хавсралт) тул тусдаа хуудас хэвээр.
- **Шалгах жагсаалт:** [ ] pinned + бусад, уншсан тэмдэглэх, badge (sidebar), [ ] Удирдах: бүх зарлал, хүлээн авагч, огноо, уншсан тоо, үйлдэл (засах/устгах/архивлах), [ ] "Үүсгэх" товч, [ ] `announcement:manage` gate.
- **Эрхэд үзүүлэх нөлөө:** Удирдах = `announcement:manage`. **URL:** Redirect `/announcements/manage` → `/announcements?tab=manage`; кодын лавлагаа 4. Notify link `/announcements/{id}` (1) — өөрчлөгдөхгүй.
- **Эрсдэл:** Бага. Тодорхойгүй: `/feed` (пин, зарлал-төст) ба `/announcements`-ийн хоорондын бизнес давхцал (§5-д).
- **Ач холбогдол:** Бага. **Хэмжээ:** S. **Хамаарал:** —.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-24 — Судалгаа: `/surveys` + `/surveys/manage`

- **Хуудсууд:** `/surveys` (миний), `/surveys/manage` (`survey:manage`), `/surveys/manage/new`, `/surveys/[id]/respond`.
- **Шалтгаан:** Sidebar-д "Миний судалгаа" ба "Судалгаа удирдах" 2 цэг; **active шалгалт `startsWith` тул хоёулаа зэрэг идэвхтэй харагдана** (platform #23: `/surveys` ба `/surveys/manage`).
- **Шийдэл:** `/surveys` tab: **Миний | Удирдах (`survey:manage`)**; `/surveys/manage/new`, `[id]`, `[id]/edit` хэвээр (SurveyForm 270 мөр + QuestionBuilder).
- **Шалгах жагсаалт:** [ ] Миний: оногдсон судалгаа (хугацаа, төлөв), бөглөх; [ ] Удирдах: жагсаалт, шинэ, төлөв (draft/active/closed), [ ] `survey:manage` gate, [ ] sidebar active алдаа засагдана.
- **Эрх:** Удирдах = `survey:manage`. **URL:** Redirect `/surveys/manage` → `/surveys?tab=manage`; кодын лавлагаа `/surveys/manage` 14 (ихэнх `revalidatePath("/surveys/manage")`, `router.push` — SurveyForm.tsx:124,262); Notify link `/surveys` (1) — өөрчлөгдөхгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Дунд. **Хэмжээ:** S. **Хамаарал:** PC-25.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-25 — Судалгааны дэлгэрэнгүй + тайлан: `/surveys/manage/[id]` + `/surveys/manage/[id]/report`

- **Хуудсууд:** `/surveys/manage/[id]` (page 140 мөр; `_components` 2 файл 193 мөр), `/surveys/manage/[id]/report` (page 40 мөр), `/surveys/manage/[id]/edit` (draft-аас бусад нь 404).
- **Шалтгаан:** Тайлан нь тухайн нэг судалгааны харагдац; page 40 мөр (хэт бага). Detail → report нэг товчоор.
- **Шийдэл:** `/surveys/manage/[id]` tab: **Дэлгэрэнгүй | Тайлан**. Засах (draft) хуудас хэвээр.
- **Шалгах жагсаалт:** [ ] Дэлгэрэнгүй: асуултууд, targets, төлөв шилжүүлэх; [ ] Тайлан: хариултын нэгтгэл, нэргүй (user_id хадгалагдаж, тайланд задрахгүй), нэгж/шүүлт; [ ] `survey:manage`; [ ] "Тайлан" товч → tab.
- **Эрх:** `survey:manage`. **URL:** Redirect `/surveys/manage/[id]/report` → `/surveys/manage/[id]?tab=report`. Notify link хамаарахгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Бага. **Хэмжээ:** S. **Хамаарал:** PC-24.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-26 — Үйлчилгээний хүсэлт: `/requests` + `/requests/report`

- **Хуудсууд:** `/requests` (ирсэн/илгээсэн, `RequestListClient`), `/requests/report` (page 37 + 5 компонент: RequestMetricCards, RequestPriorityChart, RequestTrendChart, RequestByAssigneeTable, RequestReportClient), `/requests/new`, `/requests/[id]`.
- **Шалтгаан:** Тайлан sidebar-д байхгүй, `/requests` дотор "Тайлан" товчоор (`RequestListClient.tsx:257`).
- **Шийдэл:** `/requests` tab: **Хүсэлтүүд | Тайлан**. `/requests/new` (RichText, 20MB хавсралт) хэвээр.
- **Шалгах жагсаалт:** [ ] Ирсэн/илгээсэн tab, төлөв/зэрэг, badge; [ ] Тайлан: scope (self / `hr:read(:unit)`), карт, priority chart, trend, гүйцэтгэгчээр хүснэгт; [ ] "Тайлан" товч → tab.
- **Эрх:** Тайлан scope: self бүгдэд; өргөн scope `hr:read(:unit)`. **URL:** Redirect `/requests/report` → `/requests?tab=report`; кодын лавлагаа 1. Notify link `/requests/{id}` (3) — өөрчлөгдөхгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Бага. **Хэмжээ:** S. **Хамаарал:** —.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-27 — ХАБЭА заавар + танилцсан тайлан: `/safety-briefings` + `/briefings/report`

- **Хуудсууд:** `/safety-briefings` (page 18 + `SafetyBriefingsClient` 114 мөр; `safety:manage` эсвэл `:unit`; `/settings` картаар), `/briefings/report` (page 76; `hr:read` ∥ `safety:manage` ∥ `briefing:report:unit`; sidebar "Танилцсан тайлан").
- **Шалтгаан:** Нэг "өдрийн танилцуулга/ХАБЭА" модулийн 2 хуудас: нэг нь тохиргооны картанд (`/settings`), нөгөө нь УДИРДЛАГА бүлэгт; хоёулаа `safety:manage`-аар нийтлэг. Хэт бага агуулга (114, 76 мөр).
- **Шийдэл:** `/briefings` (шинэ) tab: **Танилцсан тайлан | ХАБЭА заавар**; PC-05-ын `/settings/safety` карт хасагдаж, sidebar-д нэг цэг ("Өдрийн танилцуулга"). 
- **Шалгах жагсаалт:** [ ] Нэгж бүрийн ХАБЭА засвар, [ ] нэгжийн удамшил (баримт: байхгүй), [ ] Танилцсан тайлан (нэгж/хугацаа, танилцсан хүн), [ ] 3 эрхийн gate, [ ] өдрийн танилцуулгын модал (layout) өөрчлөгдөхгүй.
- **Эрх:** Тайлан = `hr:read` ∥ `safety:manage` ∥ `briefing:report:unit`; ХАБЭА = `safety:manage(:unit)`. **URL:** Redirect `/safety-briefings` → `/briefings?tab=safety`, `/briefings/report` → `/briefings?tab=report`; кодын лавлагаа `/safety-briefings` 2, `/briefings/report` 1. Notify link хамаарахгүй.
- **Эрсдэл:** Бага. **Ач холбогдол:** Бага. **Хэмжээ:** S. **Хамаарал:** PC-05-тай давхцал (ХАБЭА-ийн байршил — нэгийг сонго).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-28 — "Миний ..." self-service hub (зөвхөн өөр сонголт, PC-07/08/09/15/17-тай ЗӨРЧИЛДӨНӨ)

- **Хуудсууд:** `/my-profile` (page 227), `/my-schedule`, `/my-evaluations`, `/kpi`, `/okr/my`, `/tasks/my`, `/evaluations/360/my`, `/leave`, `/surveys`, `/quiz`.
- **Шалтгаан:** Ажилтан өөрийн ажлыг 10 газраас хайна; нэршил тууштай бус ("Миний X", "Өгсөн даалгавар", "Ээлжийн амралт", "Миний тест", "Миний үнэлэх санал"). `/my-profile` хуудас бусад "миний" хуудасны өгөгдлийг (`EmployeeDetailTabs` canWrite=false) аль хэдийн хэсэгчлэн агуулдаг.
- **Шийдэл (өөр):** Модуль бүрийг tab болгохын оронд нэг "Миний ажил" хуудас (`/me`) дотор "Даалгавар | KPI | OKR | Үнэлгээ | Амралт | Хуваарь" tab. **Санал: ТАТГАЛЗ** — модулийн tab-ууд (PC-07..17) нь менежерийн болон ажилтны харагдацыг нэг дор өгөх тул илүү зохимжтой; хэрэв батлавал эдгээр модулийн "Миний" tab-уудыг энэ hub-д шилжүүлнэ.
- **Шалгах жагсаалт:** [ ] Хуудас бүрийн "миний" боломж (дээрх PC-уудын шалгах жагсаалтууд), [ ] дүрээс хамаарсан tab харагдац, [ ] нэг дор ачаалах query-ийн хэмжээ (SP-01 шиг eager).
- **Эрх:** Бүгд (session). **URL:** `/my-*`, `/kpi`, `/okr/my`, `/tasks/my` бүгд redirect — notify link `/my-profile` (37) хэвээр (өөрчлөхгүй).
- **Эрсдэл:** Өндөр — eager data, notify link, модулийн эзэмшил. **Ач холбогдол:** Дунд. **Хэмжээ:** L. **Зөрчил:** PC-07, 08, 09, 11, 15, 17.
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

### PC-29 — Үгийн сүлжээ ба Үг олдог: кодын давхардал (хуудас өөрчлөхгүй)

- **Хуудсууд / файл:** `crossword/*` (7 хуудас, 40 файл) ба `wordsearch/*` (7 хуудас, 47 файл); `server/actions/crossword*.ts` ↔ `wordsearch*.ts`.
- **Шалтгаан (нотолгоо):** `CrosswordReportClient` ↔ `WordSearchReportClient` — төрлийн нэрээр нормчилсон diff 12 мөр (129/127 мөр); `ReportTables` 66/287; `ImportDialog` 21/~230; `crossword/manage/page.tsx` ↔ `wordsearch/manage/page.tsx` 16 мөр. wordsearch баримт: "crossword-ийн архитектурыг хуулсан" (phase, audience, advisory lock, close sweep) → засварыг 2 модульд давхар хийх эрсдэл (U-11 — хаах алдаа).
- **Шийдэл:** Хуудас/URL өөрчлөхгүй. `components/shared/game/`-д нийтлэг `GameReportTables`, `GameImportDialog`, `GameManageList` гаргаж, 2 модуль дуудна; серверийн хэсэгт нийтлэг `closeSweep`, audience helper. (Шинэ dependency хэрэггүй.)
- **Шалгах жагсаалт:** [ ] Хоёр модулийн бүх хуудсын регресс (тест үгүй байж болно — Тодорхойгүй), [ ] `crossword:manage`/`wordsearch:manage` gate, [ ] SSE `/api/wordsearch/[id]/stream`, [ ] импортын `guardCell` (formula injection).
- **Эрх:** Өөрчлөлтгүй. **URL:** Өөрчлөлтгүй. **Notify link:** Өөрчлөлтгүй. **Эрсдэл:** Дунд (`wordsearch` live SSE-тэй). **Ач холбогдол:** Дунд. **Хэмжээ:** L. **Хамаарал:** PC-01 (тайлангийн хэсэгт давхцаж болно).
- Шийдвэр: ☐ Батлах ☐ Татгалзах ☐ Өөрчлөх

---

## 3. Задлах шаардлагатай хэт ачаалалтай хуудас

Хэмжүүр: хуудас/компонентын мөрийн тоо (`wc -l`), нэг файл дахь `useState`/функцийн тоо, нэг хуудасны `Promise.all` query-ийн тоо. Босго: нэг компонент > 500 мөр эсвэл нэг хуудас > 5 tab/хэсэг. Зөвхөн код уншлага — runtime-д хэмжээгүй (BASELINE_METRICS-д холбоход ашиглана).

| ID | Хуудас | Нотолгоо | Санал болгох задрал | Ач | Хэмжээ |
|---|---|---|---|---|---|
| SP-01 | `/hr/[id]` | 8 tab (Үндсэн, Ажил эрхлэлт, Боловсрол&Сургалт, Чадамж&Хэл, Гэр бүл, Бусад, Хууль зүй*, Цагийн хуваарь*; *эрхээр). `_components` 10 файл **5723 мөр**: `EmploymentTab` **1939** мөр (14 функц, 48 `useState`; "Ажлын түүх" + "Томилгоо" хэсэг + чөлөө/орлон/халах), `ExtraTab` 844, `FamilyTab` 814, `EducationTab` 575, `CompetencyTab` 536. `page.tsx` (210 мөр) нэг `Promise.all`-д **21 query** (`list*`) **идэвхтэй tab-аас үл хамааран** татна (`hr/[id]/page.tsx:53-73`). Tab нь client state `defaultValue="basic"` (`EmployeeDetailTabs.tsx:91`) — URL-д хадгалагдахгүй. | (1) Tab бүрийг өөрийн өгөгдлөө татдаг сегмент/`Suspense` болгох (`?tab=` эсвэл `/hr/[id]/employment`); (2) `EmploymentTab`-г 4+ файл болгох (Ажлын түүх, Томилгоо, Чөлөө/Орлон, Халалт); (3) tab-ыг URL-д хадгалах. | Өндөр | L |
| SP-02 | `/quiz/manage/new` (+ `/[id]/edit`) | `QuizForm.tsx` **1025 мөр**, 1 экспортлогдсон функц, 29 `useState`; `quiz/manage/new/_components` 1193 мөр; `/[id]/edit` (58 мөр page) ижил формыг дахин ашиглана. Мөн `LiveSessionForm` 510 мөр тусдаа хуудас (`/quiz/manage/live/new?quizId=`). | Алхамт (wizard) загвар: Үндсэн → Асуулт сонгох → Оролцогч (audience) → Хугацаа/Тохиргоо; алхам тус бүр өөрийн компонент; нэг Zod schema хэвээр. | Өндөр | L |
| SP-03 | `/tasks/[id]` | `page.tsx` **432 мөр** (хамгийн урт page; мэдээлэл, сунгалтын карт, биелэлтийн хос, timeline бүгд нэг page-д), `TaskActions.tsx` **570** мөр (`tasks/[id]/_components` зөвхөн 1 файл). | Page-ийг `TaskHeader`, `ExtensionCard`, `ProgressTimeline`, `SubmissionHistory` болгох; `TaskActions`-ыг үйлдэл тус бүрээр (submit/return/extend/cancel) тусгаарлах. Гол ашиг: тест, `startTask` (импортлогдоогүй — tasks #1) нэмэхэд хялбар. | Дунд | M |
| SP-04 | `/quiz/report` | 7 tab (Нэгдсэн, Уралдаан, Үгийн сүлжээ, Үг олдог, Энгийн, Заавал, Дадлага), 14 файл **1942 мөр** (`QuizLiveTab` 488). Tab-аар lazy-load + `cache[tab]` аль хэдийн байгаа (сайн). Tab URL-д хадгалагдахгүй (`useState<TabKey>("combined")`). PC-01 батлагдвал +2 tab-ын агуулга орно. | Задлах шаардлагагүй — харин tab-ыг URL-д хадгалж (`?tab=`), tab компонентуудыг `next/dynamic`-аар ачаалах; PC-01-ийн хамт ордог. | Дунд | S–M |
| SP-05 | `/hr/dashboard` | page 180 мөр + 16 компонент **2157 мөр** (график, MetricCards, тэтгэвэр, чөлөө, чадвар алдалт, даалгавар хэсэг); нэг `getHrDashboardData`. | Хэсгүүдийг (`Suspense` + тусдаа server fetch) бие даасан карт болгох, график client-chunk lazy. PC-18-тай хамт. | Дунд | M |
| SP-06 | `/chat` + глобал `MiniChatWindow` | `chat/_components/MessageArea.tsx` **1173** мөр (21 `useState`) ба `components/chat/MiniChatWindow.tsx` **1057** мөр — хоёулаа мессежийн render + composer; хуваалцдаг нь зөвхөн `ReactionBar`, `emoji-categories` (`MiniChatWindow.tsx:26-27`). `GroupInfoModal` 446. `chat/_components` 8 файл **2761** мөр. | Нийтлэг `MessageList`/`MessageBubble`/`Composer` гаргаж хоёр газар дахин ашиглах (засвар давхар хийх эрсдэл буурна). Хуудас/URL өөрчлөхгүй. | Дунд | L |

Хяналтад (босгоос бага зэрэг доош эсвэл бага ач холбогдол; санал болгох үйлдэл — зөвхөн анхаарах):

| Хуудас | Файл / мөр | Тэмдэглэл |
|---|---|---|
| `/files` | `files-explorer.tsx` 803 мөр (11 `useState`), `files/_components` 7 файл 1841 | Хавтас/хуваалцах/зөөх/preview нэг компонент; (I1: >6MB upload) |
| `/settings/badges` | `BadgesClient.tsx` 598 | Жагсаалт+tier+олгох+дахин тооцох нэг client |
| `/feed` | `PostComposer.tsx` 581 | Пост+kudos+poll composer нэг компонент |
| `/meetings/[id]` | page 252 + 10 компонент 1725 | Dialog-ууд аль хэдийн тусгаарлагдсан — сайн загвар |
| `/hr` формууд | `EmployeeForm.tsx` 532 мөр, 25 талбар | PC-19 / PC-20-тай холбоотой |
| `/leave/requests`, `/leave/calendar` | 558, 659 | PC-15-д tab-д lazy-load хийх |
| `/work-schedule/monthly` | `MonthlyScheduleClient` 516 + `ScheduleMatrix` 513 | PC-17-д tab-д lazy-load |

---

## 4. Навигаци

### 4.1 Одоогийн цэсний логик (`sidebar.tsx:65-199`, `platform.md` (а))

Sidebar: **59 цэг (58 нь бүлэгт + доод "Тохиргоо")**, **14 бүлэг** (нэг нэргүй + 13 нэртэй). Бүлгүүд хураагддаггүй/дэлгэгддэггүй (зөвхөн бүхэл sidebar-ыг хураах `collapsedState`, `sidebar.tsx:219`) — бүх харагдах цэг үргэлж нээлттэй.

| Бүлэг | Цэг | Ажиглалт |
|---|---|---|
| (нэргүй) | 6 | Хяналтын самбар, Мэдээллийн урсгал, Зарлал, Дотоод чат, Албан захидал, Үйлчилгээний хүсэлт — самбар + харилцаа 5 холилдсон, бүлэг нэргүй |
| УДИРДЛАГА | 7 | Танилцсан тайлан (ХАБЭА/HR тайлан) + бүтэц (Байгууллага, Нэгж, Албан тушаал) + Хэрэглэгч, Дүр + Үйлдлийн лог — "Танилцсан тайлан" өөр бүлэгт хамаарна |
| ХҮНИЙ НӨӨЦ | 12 | HR 4 + Амралт 6 + хувийн 2 (Миний хуваарь, Миний профайл) — хамгийн том бүлэг; ажилтан бүрт зориулсан хувийн хуудас менежерийн хэрэгсэлтэй холилдсон |
| ФАЙЛЫН САН | 1 | 1 цэгтэй бүлэг |
| ДААЛГАВАР | 3 | PC-11 |
| ХУРАЛ | 2 | PC-13 |
| ҮНЭЛГЭЭ | 5 | Гүйцэтгэлийн үнэлгээ, Үнэлгээний тайлан, 360° санал, Миний үнэлэх санал, Миний үнэлгээ — 3 "миний"/"үнэлэх" нэр төстэй (PC-09/10) |
| ТЕСТ/ШАЛГАЛТ · ҮГИЙН СҮЛЖЭЭ · ҮГ ОЛДОГ | 3+3+3 | PC-04 |
| СУДАЛГАА | 2 | PC-24 |
| KPI | 3 | PC-08 |
| OKR | 4 | PC-07 |
| ЦАГИЙН ХУВААРЬ | 4 | PC-17 |
| (доод) Тохиргоо | 1 | `/settings` — эрх шалгадаггүй, 5 карт |

Бусад ажиглалт (код/баримтаар):
- **Харагдах тоо дүрээс хамаарна:** org-admin ойролцоогоор 58–59 цэг (хуудас гүйлгэх шаардлагатай; тооцоолол — runtime-д хэмжээгүй), энгийн ажилтан ойролцоогоор 19–20 цэг (эрх шаардахгүй цэгүүд: самбар/харилцаа 6, амралт/хуваарь/профайл 3, файл, даалгавар, хурал, 360°/үнэлгээ 2, тест, судалгаа, KPI, OKR 2, тохиргоо) — тоолол `permission`/`anyPermission` байхгүй зүйлээс.
- **Нэр давхцал:** "Тайлан" ×2 (Үгийн сүлжээ, Үг олдог), "Асуултын сан" (quiz, crossword) ба "Үгийн сан" (wordsearch), "тохиргоо" нэртэй 3 цэг ("KPI тохиргоо", "OKR тохиргоо", "Амралтын дүрэм" ...) ба `Тохиргоо` дээд товч.
- **Икон:** `BarChart3` 8 цэгт, `Target` KPI ба OKR-д давхцана (`sidebar.tsx:65-199`, `icon:` тоолол).
- **Нэршил тууштай бус:** "Миний X" (Миний тест, KPI, OKR, хуваарь, профайл, үнэлгээ, даалгавар, судалгаа, үнэлэх санал) ба "Өгсөн даалгавар", "Ээлжийн амралт", "Хурлын үүрэг", "Зорилгын мод" — "миний" болон модулийн нэр хоёр хэв маяг.
- Header: **хайлт, байгууллагын лого, auto-breadcrumb байхгүй** (platform.md §(в) "Орхисон"); 59 цэгтэй цэс хайлтгүй.

### 4.2 Гол үйлдэлд хүрэх товшилтын тоо

Тоолол: sidebar-аас эхэлж, эцсийн форм/dialog нээгдэх хүртэл; кодын `href`/`router.push`-аас тооцсон (runtime-д хэмжээгүй). "Санал" = энэ баримтын зөвлөмж (PC-ууд) батлагдсан тохиолдолд.

| Үйлдэл | Одоогийн зам | Товшилт | Санал | Тайлбар |
|---|---|---|---|---|
| Даалгавар өгөх | Өгсөн даалгавар → "Даалгавар өгөх" → `/tasks/new` форм | 2 (+ форм) | 2 (drawer) | Одоо товч **зөвхөн** `/tasks/assigned`-д (`tasks/assigned/page.tsx:20`); `/tasks/unit`-оос шууд өгөх боломжгүй (PC-11/12) |
| Амралт хүсэх | Ээлжийн амралт → "Хүсэх" dialog | 2 | 2 | Өөрчлөлтгүй (сайн) |
| Амралт батлах (HR) | Амралтын хүсэлт → батлах | 2 | 3 (tab нэмэгдэнэ) → дүрээр default tab-тай бол 2 | PC-15-ийн сул тал; role-default tab шаардлагатай |
| Хурлын үүрэг үнэлэх | Хурлын үүрэг → хурал сонгох → target мөрөнд "Үнэлэх" (`EvaluateDialog`, `canEvaluate`) | 3 | 3 | Өөрчлөлтгүй; 3-аас бага болгох боломж Тодорхойгүй |
| HR ажилтан нэмэх | Ажилчид → "Шинэ ажилтан" → `/hr/new` | 2 | 2 | **Эсвэл** Хэрэглэгчид → Нэмэх (2) — профайлгүй хэрэглэгч үүсгэнэ (PC-20) |
| Ажилтны томилгоо өөрчлөх | Ажилчид → ажилтан → "Ажил эрхлэлт" tab → "Томилгоо" хэсэг → dialog | 4 | 4 (SP-01-ээр tab URL) | Эсвэл Хэрэглэгчид → засах → "Томилгоо" (3) — давхар зам |
| Нэгжийн төрөл нэмэх | Нэгжийн бүтэц → "Төрлүүд" товч → "Нэмэх" → `/units/types/new` | 3 (3 хуудас) | 3 (dialog) | PC-21/22; тохиргооны хуудас sidebar-д байхгүй |
| Албан тушаал нэмэх | Албан тушаалууд → "Нэмэх" → `/positions/new` | 2 | 2 (dialog) | Хуудас солилтгүй болно |
| Эрх/дүр оноох | Хэрэглэгчид → засах → "Роль" хэсэг | 3 | 3 | `UserRolesSection` UI gate-гүй (FEATURE_MAP §4.1) |
| Гүйцэтгэлийн үнэлгээ эхлүүлэх | Гүйцэтгэлийн үнэлгээ → "Эхлүүлэх" → `/evaluations/[id]` | 3 | 3 | |
| Тоглоомын тайлан үзэх (crossword) | Үгийн сүлжээ → Тайлан **эсвэл** Миний тест → Тайлан → "Үгийн сүлжээ" tab | 1 / 3 | 2 (Тест, тоглоом → Тайлан → tab) | PC-01/04: давхар зам арилна |
| Тест үүсгэх, live session | Тест удирдах → "Шинэ" / мөр "Live" (`/quiz/manage/live/new?quizId=`) | 2 / 2 | 2 / 2 | Live зөвхөн `quizId` query-тэй хуудас (SP-02) |
| Зарлал нийтлэх | Зарлал → "Үүсгэх" → `/announcements/new` | 2 | 2 | |
| Судалгаа үүсгэх | Судалгаа удирдах → "Шинэ" | 2 | 2 (tab) → 3 | PC-24: tab нэмэхэд +1 хэрэв sidebar нэг цэг |
| Миний KPI / OKR харах | Миний KPI / Миний OKR | 1 / 1 | 1 / 2 (OKR: tab) | PC-07-д "Миний" tab default болгох |
| Өөрийн профайл | Миний профайл | 1 | 1 | |
| Мэдэгдлээс шилжих | Хонх → мэдэгдэл | 2 | 2 | Link-үүд 37 цэг `/my-profile`, бусад `/tasks/{id}`, `/meetings/{id}` г.м. |

Дүгнэлт: тоо өөрчлөгдөхгүй/буурах нь Даалгавар өгөх (бүх scope-оос боломжтой), Тайлан, Нэгжийн төрөл (хуудас солилт хасагдана). **Нэмэгдэх нь** амралт батлах, OKR/судалгаа (tab-д очих +1) — үүнийг default-tab-by-role ба sidebar deep link (`?tab=`)-ээр тэглэх шаардлагатай.

### 4.3 Давхар замууд (нэг зорилгод 2+ зам)

| № | Давхар зам | Нотолгоо | Холбоотой |
|---|---|---|---|
| 1 | Хүн/хэрэглэгч үүсгэх: `/hr/new` (users + profile) ↔ `/users/new` (users л) | `employees.ts:249,276` vs `users.ts:230` | PC-20 |
| 2 | Нэгж/албан тушаалд оноох: `/hr/[id]` "Томилгоо" ↔ `/users/[id]/edit` "AssignmentsSection" | `employee-employment.ts:395-396`, `assignments.ts` | PC-20 |
| 3 | Тоглоомын тайлан: `/quiz/report` tab ↔ `/crossword/report` ↔ `/wordsearch/report` | `QuizCrosswordTab` нь `ByCrosswordTable`-ийг дахин ашигладаг | PC-01 |
| 4 | OKR мод: `/okr` ↔ `/okr/manage` | Ижил `OkrTreeView` | PC-07 |
| 5 | HR тайлан: `/hr/dashboard` ↔ `/hr/children` | Хоорондоо холбоос (`dashboard/page.tsx:74`, `children/page.tsx:92`) | PC-18 |
| 6 | Албан тушаал: `/positions` ↔ `/work-schedule/positions` ("Албан тушаалын тохиргоо") | Нэр төстэй, өөр зорилго | PC-17, PC-22 |
| 7 | Тохиргоо: sidebar-ын `Тохиргоо` (5 карт) ↔ модуль бүрийн "...тохиргоо" цэг | KPI/OKR/Амралт/Цаг | PC-05, PC-06 |
| 8 | Үнэлгээний 4 тусдаа систем: `/evaluations`, `/evaluations/360`, `/kpi`, `/okr` — өгөгдөл холбогдоогүй (360° ↔ evaluations), evaluations нь KPI/OKR-ийг лавлагаа болгон уншина | FEATURE_MAP §5.2 | PC-09, PC-10 |
| 9 | Чат: sidebar `/chat` + header icon + глобал хөвөх icon/мини цонх (`/chat` дээр нуугдана) | chat.md, `layout.tsx:162` | Зориуд давхар (чат widget) — Тодорхойгүй: сайн шийдэл |
| 10 | Зарлал ба Мэдээллийн урсгал (пин, reaction): `/announcements` ↔ `/feed` | FEATURE_MAP §3 "feed-ээс тусдаа" | Тодорхойгүй (бизнесийн зорилго өөр байж болно) |
| 11 | Нэмэх товчоор орох "Миний" хуудас: `/evaluations` (хоосон) ↔ `/my-evaluations` | `evaluations/page.tsx:31` | PC-09 |

### 4.4 Sidebar-д байхгүй ч route-той хуудас

Бүх `new`/`[id]`/`edit` дэд хуудас хэвийн (жагсаалтаас орно). Анхаарал татах — **үндсэн ажлын хуудас** боловч sidebar-д шууд байхгүй:

| Route | Орох зам | Санал |
|---|---|---|
| `/quiz/report` | `/quiz` "Тайлан" товч | PC-01/04: sidebar-д "Тайлан" |
| `/requests/report` | `/requests` "Тайлан" товч | PC-26 |
| `/units/types` | `/units` "Төрлүүд" товч | PC-22 |
| `/settings/values`, `/vision`, `/settings/competencies`, `/settings/badges`, `/safety-briefings` | `/settings` карт | PC-05 |
| `/announcements/manage` | `/announcements` товч | PC-23 |
| `/notifications` | Хонхны "Бүгдийг харах" | Зориуд (header-ээс) |
| `/crossword/[id]/play`, `/wordsearch/[id]/play`, `/quiz/[id]/take`, `/quiz/live/[sessionId]` | `/quiz` ("Тоглох") | Зориуд |

### 4.5 Хүрэх замгүй / эвдэрсэн орох зам

| Route / зам | Нотолгоо | Төлөв |
|---|---|---|
| `/quiz/{id}/result` | `quiz/_components/MyQuizList.tsx:121` `href=/quiz/${quiz.id}/result`; тийм route байхгүй; `QuizCard` нь `MyQuizBoard`-ээр импортлогддог (идэвхтэй) | 404 — энэ нь нэгтгэлтэй үл хамаарах засвар (AUDIT-д оруулах) |
| `/evaluations/360/result/[subjectId]` — subject өөрийн үр дүн | Зөвхөн мөчлөгийн дэлгэрэнгүйн "Үр дүн" товч | PC-10 |
| `/settings/evaluation` (CLAUDE.md-д заасан) | `settings/` дотор `evaluation` хавтас үгүй; `/settings` карт үгүй | Хэрэгжээгүй функц (evaluations #1) |
| `/tasks/new` | Зөвхөн `/tasks/assigned`-ийн товчоор | PC-11/12 |
| `/quiz/manage/live/new` | Зөвхөн `?quizId=` query-тэй мөр товчоор; sidebar/жагсаалт "Live үүсгэх" тусдаа цэггүй | SP-02 |
| Архивласан зарлал үзэх/сэргээх | UI үгүй (announcements) | PC-23-д шүүлт болгох боломж |
| `/vision` | briefings баримт "хуудас байхгүй" гэсэн, org-values баримт `/settings` картаар орох гэсэн (зөрөөтэй) | Тодорхойгүй — энэ баримт org-values-г баримтлав |
| `/crossword/[id]/play` scoped audience | Тор үүсгэгч targets-д ороогүй бол `/quiz` жагсаалтад харагдахгүй (crossword баримт) | Хэсэгчлэн ажиллахгүй |
| Sidebar-д байгаа боловч хуудас эрхгүй: `/leave/calendar`, `/leave/balances` (`leave:read:unit`) | `access-matrix.json`: `manager.a` → forbidden; platform.md эрхийн жагсаалт | PC-15-д засна |
| `guard`-гүй, 500 өгдөг хуудас: `/hr/new`, `/roles/new`, `/positions/new`, `/units/new`, `/wordsearch/report` (`manager.a`, `emp1.a`) | `access-matrix.json` `serverError`; AUDIT_REPORT HTTP 500 | PC-21 (dialog болгож 5 хуудас алга болно); бусад нь аудитын тусдаа |
| Эрхгүй боловч 200: `/units/types`, `/units/types/new`, `/users/new` (`emp1.a`) | `access-matrix.json`; SEC-003 | PC-22 нь SEC-003-ийн засвартай хамт |

### 4.6 Breadcrumb байхгүй (CLAUDE.md шаардсан)

- CLAUDE.md: "Breadcrumbs for location". Одоо breadcrumb = `PageHeader`-ийн `breadcrumbs` prop (`PageHeader.tsx:12,19`), header-д автомат breadcrumb **байхгүй** (platform.md).
- 122 хуудас (`src/app/(app)`) дундаас `breadcrumbs=` ашигласан нь **39** (page эсвэл `_components`-д), **83 хуудас бүрэн дутуу** (my-profile-тай). `(guarded)` доторх жишээ: `/hr`, `/hr/[id]`, `/hr/[id]/edit`, `/hr/new`, `/hr/children`, `/hr/dashboard`, `/tasks/my|assigned|unit`, `/meetings`, `/evaluations/*`, `/quiz/*` (`/quiz/manage/new`, `/quiz/manage/live/new`, `/quiz/manage/[id]/edit`), `/surveys/manage/*`, `/okr/*`, `/kpi/*`, `/settings/*`, `/letters/[id]`, `/requests/[id]`.
- Хамгийн ач холбогдолтой дутагдал: **гүн дэд хуудас** (`/hr/[id]/edit`, `/quiz/manage/[id]/edit`, `/surveys/manage/[id]/edit`, `/evaluations/360/review/[assignmentId]`).
- **Санал (NV-05):** Route-ын нэгдсэн зураглалаас (`routes.ts`: path → {label, parent}) header-д автомат breadcrumb; `PageHeader`-ийн `breadcrumbs` prop-ыг override болгон хадгална. Ач: Дунд, Хэмжээ: M. PC-ууд (tab, dialog) хэрэгжсэний дараа хийх нь зохимжтой — route цөөрнө.

### 4.7 Навигацийн асуудлын жагсаалт

| ID | Асуудал | Нотолгоо | Холбоотой санал |
|---|---|---|---|
| NV-01 | Sidebar 59 цэг/14 бүлэг, бүлэг хураагддаггүй, хайлтгүй | `sidebar.tsx:65-199,219`; header хайлт орхисон | PC-04,07,08,09,11,15,17,18,22,24 |
| NV-02 | Нэр/икон давхцал ("Тайлан" ×2, `BarChart3` ×8, `Target` ×2) | `sidebar.tsx` | PC-04 |
| NV-03 | Бүлгийн агуулга холимог (нэргүй, УДИРДЛАГА, ХҮНИЙ НӨӨЦ-д хувийн хуудас) | platform.md (а) | PC-28, PC-27 |
| NV-04 | "Миний …" нэршил тууштай бус | sidebar | PC-09/10 |
| NV-05 | Breadcrumb 83/122 хуудсанд байхгүй, автомат биш | grep `breadcrumbs=` | §4.6 |
| NV-06 | Үндсэн ажлын хуудас sidebar-д үгүй (`/quiz/report`, `/requests/report`, `/units/types`) | §4.4 | PC-01,22,26 |
| NV-07 | Хүрэх замгүй/эвдэрсэн (`/quiz/{id}/result` 404, 360° үр дүн, `/settings/evaluation`, `/tasks/new` ганц зам) | §4.5 | PC-10,11,12 |
| NV-08 | Tab-ууд URL-д хадгалагддаггүй (`hr/[id]` `defaultValue`, `quiz/report` `useState`, `ScheduleReportTabs` `useState`) → deep link, Back, мэдэгдлийн link ажиллахгүй | `EmployeeDetailTabs.tsx:91`, `QuizReportClient.tsx`, `ScheduleReportTabs.tsx:19` | **Бүх tab-ын PC нөхцөл**: `?tab=` |
| NV-09 | `next.config.ts` redirects = 0; одоогоор нэгтгэхэд хуучин URL/мэдэгдлийн link хугарна | `grep redirect next.config.ts` | Бүх PC (URL хэсэг) |
| NV-10 | Sidebar эрх ≠ хуудасны эрх (`/leave/calendar`, `/leave/balances`, `/kpi/report`, `/okr/report`, `/tasks/assigned`) | access-matrix, FEATURE_MAP §5.3 | PC-08, 11, 15 |
| NV-11 | `/settings` эрх шалгахгүй, 5 карт, `/settings/evaluation` үгүй; тохиргооны хуудсууд 3 prefix | `settings/page.tsx:57` | PC-05, 06 |
| NV-12 | Header хайлт, байгууллагын лого байхгүй (CLAUDE.md-д шаардсан) | platform.md §(в) | NV-01-ийн нэмэлт (PC-аас тусдаа) |

---

## 5. Одоогийн ба санал болгож буй sitemap

Нөхцөл: энд "санал болгосон" = **зөвлөмж болгосон PC-уудыг бүгдийг батлавал** (PC-03-ийн B хувилбар, PC-06, PC-19, PC-20, PC-28, PC-29-ийг тооцоогүй). Хэрэглэгч санал бүрийг бие даан шийднэ — доорх харьцуулалтыг шийдвэрийн дараа шинэчилнэ.

### 5.1 Тоон харьцуулалт

| Үзүүлэлт | Одоо | Санал (бүх зөвлөмж) |
|---|---|---|
| Page route (`page.tsx`) | 125 | ≈ 82 (−43) |
| Sidebar цэг (Тохиргоо-той) | 59 | ≈ 30 (−29) |
| Sidebar бүлэг | 14 | 10 |
| Шинээр хэрэгтэй redirect (хуучин URL → шинэ) | 0 | ≈ 45 |

Тооцооллын тэмдэглэл: route −43 = PC-01 (2) + 02 (2) + 07 (3) + 08 (2) + 09 (2) + 10 (1) + 11 (2) + 12 (1) + 13 (1) + 14 (1) + 15 (3) + 16 (2) + 17 (3) + 18 (3) + 21 (8) + 22 (2) + 23 (1) + 24 (1) + 25 (1) + 26 (1) + 27 (1). Sidebar −29 = PC-04 (−5) + 07 (3) + 08 (2) + 09 (2) + 10 (1) + 11 (2) + 13 (1) + 15 (3) + 16 (2) + 17 (3) + 18 (3) + 22 (1) + 24 (1). (Тооцоолол; PC-27 `/briefings` шинэ цэгийг оруулсан.)

### 5.2 Модуль тус бүрээр (Одоо → Санал)

| Модуль | Одоогийн route (тоо) | Санал болгосон route (тоо) | PC |
|---|---|---|---|
| tasks | `/tasks/my`, `/assigned`, `/unit`, `/new`, `/[id]` (5) | `/tasks` (tab: Надад · Өгсөн · Нэгж; drawer: шинэ), `/tasks/[id]` (2) | 11, 12 |
| leave | `/leave`, `/requests`, `/calendar`, `/balances`, `/rules`, `/holidays` (6) | `/leave` (tab: Миний · Хүсэлтүүд · Календарь · Үлдэгдэл · Тохиргоо) (1) | 15, 16 |
| hr | `/hr`, `/new`, `/[id]`, `/[id]/edit`, `/dashboard`, `/children`, `/change-requests`, `/my-profile` (8) | `/hr` (tab: Ажилчид · Дашбоард · Хүүхэд · Хүсэлт), `/hr/new`, `/hr/[id]` (tab нь URL-тай), `/hr/[id]/edit`, `/my-profile` (5) | 18 (19, 20, SP-01) |
| work-schedule | `/work-schedule`, `/positions`, `/monthly`, `/report`, `/my-schedule` (5) | `/work-schedule` (tab ×4), `/my-schedule` (2) | 17 |
| okr | `/okr`, `/my`, `/report`, `/manage` (4) | `/okr` (tab: Мод · Миний · Тайлан · Мөчлөг) (1) | 07 |
| kpi | `/kpi`, `/report`, `/manage` (3) | `/kpi` (tab ×3) (1) | 08 |
| evaluations | `/evaluations`, `/[id]`, `/dashboard`, `/my-evaluations` (4) | `/evaluations` (tab: Миний · Жагсаалт · Тайлан), `/evaluations/[id]` (2) | 09 |
| review360 | `/evaluations/360`, `/[id]`, `/my`, `/review/[assignmentId]`, `/result/[subjectId]`, `/settings/competencies` (6) | `/evaluations/360` (tab: Миний · Мөчлөг), `/[id]`, `/review/[assignmentId]`, `/result/[subjectId]`, `/settings/competencies` (5) | 10 |
| meetings | `/meetings`, `/new`, `/[id]`, `/dashboard` (4) | `/meetings` (tab: Хурлууд · Тайлан; dialog: шинэ), `/meetings/[id]` (2) | 13, 14 |
| quiz + crossword + wordsearch | quiz 12, crossword 7, wordsearch 7 (26) | quiz 12 (`/quiz/report` бүх тайлангийн tab; `/quiz/manage` 3 төрлийн tab), crossword 5 (`bank`, `manage/new`, `manage/[id]`, `[id]/play`, `attempts/[id]`), wordsearch 5 (нийт 22) | 01, 02, (03), 04 |
| surveys | `/surveys`, `/respond`, `/manage`, `/manage/new`, `/manage/[id]`, `/[id]/edit`, `/[id]/report` (7) | `/surveys` (tab: Миний · Удирдах), `/[id]/respond`, `/manage/new`, `/manage/[id]` (tab: Дэлгэрэнгүй · Тайлан), `/manage/[id]/edit` (5) | 24, 25 |
| requests | `/requests`, `/new`, `/[id]`, `/report` (4) | `/requests` (tab: Хүсэлтүүд · Тайлан), `/new`, `/[id]` (3) | 26 |
| announcements | `/announcements`, `/[id]`, `/new`, `/[id]/edit`, `/manage` (5) | `/announcements` (tab: Миний · Удирдах), `/[id]`, `/new`, `/[id]/edit` (4) | 23 |
| org-structure | organizations ×3, units ×3, units/types ×3, positions ×3, users ×3 (15) | `/organizations`, `/units` (tab: Нэгж · Төрөл · Албан тушаал; dialog: нэмэх/засах), `/users`, `/users/new`, `/users/[id]/edit` (5 — `/units/types`, `/positions` redirect болж, tab-д) | 21, 22 (20) |
| briefings | `/briefings/report`, `/safety-briefings` (2) | `/briefings` (tab: Тайлан · ХАБЭА) (1) | 27 |
| settings | `/settings`, `/settings/values`, `/vision`, `/settings/badges` (org-values 2 + badges 1 + platform) | `/settings` + layout дэд цэг: `/settings/values`, `/settings/vision`, `/settings/competencies`, `/settings/badges` (route тоо хэвээр) | 05 |
| Бусад (feed, chat, files, letters, notifications, dashboard, audit, auth, platform) | Өөрчлөлтгүй | Өөрчлөлтгүй | — |

### 5.3 Одоо ба санал болгосон sidebar (хоёр багана)

| Одоо (14 бүлэг, 59 цэг) | Санал (10 бүлэг, ≈30 цэг) |
|---|---|
| **(нэргүй)** Хяналтын самбар · Мэдээллийн урсгал · Зарлал · Дотоод чат · Албан захидал · Үйлчилгээний хүсэлт (6) | **(нэргүй)** — өөрчлөлтгүй (6); Зарлал/Хүсэлт доторх tab |
| **УДИРДЛАГА** Танилцсан тайлан · Байгууллагууд · Нэгжийн бүтэц · Албан тушаалууд · Хэрэглэгчид · Дүрүүд · Үйлдлийн лог (7) | **УДИРДЛАГА** Өдрийн танилцуулга (`/briefings`) · Байгууллагууд · Бүтэц (`/units` hub) · Хэрэглэгчид · Дүрүүд · Үйлдлийн лог (6) |
| **ХҮНИЙ НӨӨЦ** HR Дашбоард · Ажилчид · Хүүхдийн бүртгэл · Өөрчлөлтийн хүсэлт · Ээлжийн амралт · Амралтын хүсэлт · Амралтын календарь · Үлдэгдэл хяналт · Амралтын дүрэм · Баярын өдрүүд · Миний хуваарь · Миний профайл (12) | **ХҮНИЙ НӨӨЦ** Ажилчид (`/hr` tab) · Ээлжийн амралт (`/leave` tab) · Цагийн хуваарь (`/work-schedule` tab; `schedule:manage`) · Миний хуваарь · Миний профайл (5) |
| **ФАЙЛЫН САН** Файлын сан (1) | **ФАЙЛЫН САН** — өөрчлөлтгүй (1; нэргүй бүлэгт шилжүүлэх нь сонголт) |
| **ДААЛГАВАР** Миний · Өгсөн · Нэгжийн (3) | **ДААЛГАВАР** Даалгавар (`/tasks`) (1) |
| **ХУРАЛ** Хурлын үүрэг · Хурлын тайлан (2) | **ХУРАЛ** Хурлын үүрэг (`/meetings` tab) (1) |
| **ҮНЭЛГЭЭ** Гүйцэтгэлийн үнэлгээ · Үнэлгээний тайлан · 360° санал · Миний үнэлэх санал · Миний үнэлгээ (5) | **ҮНЭЛГЭЭ** Гүйцэтгэлийн үнэлгээ (tab) · 360° санал (tab) (2) |
| **ТЕСТ/ШАЛГАЛТ** Миний тест · Тест удирдах · Асуултын сан (3) **ҮГИЙН СҮЛЖЭЭ** Асуултын сан · Үүсгэх · Тайлан (3) **ҮГ ОЛДОГ** Үгийн сан · Үүсгэх · Тайлан (3) | **ТЕСТ, ТОГЛООМ** Миний тест · Удирдах (tab) · Асуултын сан · Тайлан (4) |
| **СУДАЛГАА** Миний · Удирдах (2) | **СУДАЛГАА** Судалгаа (tab) (1) |
| **KPI** Миний · Тайлан · Тохиргоо (3) **OKR** Мод · Миний · Тайлан · Тохиргоо (4) | **ЗОРИЛГО, KPI** KPI (tab) · OKR (tab) (2) |
| **ЦАГИЙН ХУВААРЬ** 4 цэг | (дээрх ХҮНИЙ НӨӨЦ-д нэгдсэн) |
| **(доод)** Тохиргоо | **(доод)** Тохиргоо — `/settings` layout дэд цэгтэй (5 хуудас) |

Анхаар: энэ нь санал, шийдвэр биш. `/work-schedule` (`schedule:manage`) нь HR-д биш өөр бүлэгт хамаарах эсэх (одоо өөрийн бүлэг) — Тодорхойгүй, хэрэглэгчийн шийдвэр.

### 5.4 Зөвлөмж болгох дараалал (хэрэгжүүлэхэд — шийдвэрийн дараа)

1. **Дэд бүтэц:** `FormDialog`, `TabbedPage` (URL `?tab=` синк), `redirects()` бүртгэл, `routes.ts` (breadcrumb). Эдгээргүйгээр PC-уудыг эхлүүлэхгүй (NV-08, NV-09).
2. Бага эрсдэлтэй тайлан/жагсаалтууд: PC-01, 04, 08, 13, 23, 24, 25, 26, 27.
3. Өдөр тутмын гол урсгал: PC-11/12, 15/16, 18, 17.
4. Бүтэц/хэрэглэгч: PC-21, 22, PC-20 (бизнес шийдвэрийн дараа), SEC-003-тай хамт.
5. Задалт (SP-01..06) — tab-ыг URL-д хадгалах PC-18-тай зэрэг SP-01, SP-05.

---

## 6. Нээлттэй асуулт (DECISIONS.md-д нэгтгэх)

1. PC-20: `/users` ↔ `/hr` — A / B / C? Профайлгүй хэрэглэгч (service account, super-admin) зориуд байх уу? (Тодорхойгүй)
2. Tab-ын URL загвар: `?tab=` (query) уу, эсвэл дэд route (`/hr/[id]/employment`) уу? Мэдэгдлийн link ба SEO-гүй (дотоод систем) тул query боломжтой.
3. Хуучин URL redirect-ийг хэр удаан хадгалах (мэдэгдлийн `link` DB-д хадгалагдсан тул байнгийн санал болгов).
4. PC-27 ба PC-05: ХАБЭА-г `/settings` дор үлдээх үү, `/briefings` дор үү?
5. PC-06 ба PC-28 (өөр сонголтууд) — хүсэх үү? (Зөвлөмж: үгүй.)
6. Амралт батлах (PC-15) +1 товшилтыг role-default tab-аар тэглэх үү?
7. `/work-schedule` аль бүлэгт (ХҮНИЙ НӨӨЦ уу, тусдаа уу)?
8. `/settings`-ийн эрхийн gate (одоо session-only): засах уу (SEC-003-тай холбоотой)?
9. `/quiz/{id}/result` 404 холбоосыг PC-ээс тусад нь засах (AUDIT-д).

