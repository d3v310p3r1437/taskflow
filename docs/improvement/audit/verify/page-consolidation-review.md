# PAGE_CONSOLIDATION — санал бүрийн бие даасан хяналт

> PLAN §1.5. Зөвхөн унших (код/DB/git-д хүрээгүй). Огноо: 2026-11-11. Хяналтын эх сурвалж: `src/app/(app)/(guarded)/**`, `src/components/layout/sidebar.tsx`, `src/lib/quiz-taker-guard.ts`, `src/app/(app)/(guarded)/layout.tsx`, `src/proxy.ts`, `next.config.ts`, `src/server/actions/*`.
> Дүгнэлт: **Зөвлөе** / **Нөхцөлтэй** / **Зөвлөхгүй**. Runtime-д туршаагүй; "нотолсон" = кодоор шалгасан, "таамаг" = тэмдэглэсэн.

## 0. Бүх саналд хамаарах дэд бүтцийн олдвор (код дээр нотолсон)

| № | Олдвор | Нотолгоо | Нөлөө |
|---|---|---|---|
| X-1 | Sidebar active = `usePathname()` + гар бичмэл хасалтын жагсаалт; query (`?tab=`) тооцохгүй | `sidebar.tsx:230-245` | tab-руу deep link-тэй 2+ sidebar цэг ижил path-д байвал зэрэг active эсвэл хэзээ ч active болохгүй. Хасалтын жагсаалт (`/hr`, `/leave`, `/kpi`, `/okr`, `/quiz`, `/work-schedule`, `/evaluations`, `/meetings`, `/tasks/my`) PC бүрийн дараа **заавал** цэвэрлэх/шинэчлэх; эс бөгөөс алдаа (жишээ `item.href==="/evaluations"` нь `/evaluations/360`-г хасдаг) |
| X-2 | `next.config.ts` `redirects()` 0; ямар ч redirect байхгүй | `next.config.ts` | Redirect-ийг config-д (query-тэй `source→destination` нь query-г автоматаар дамжуулдаг, харин `?tab=` нэмэхэд `has/ query` шаардлагагүй) эсвэл хуудас доторх `redirect()`. Config redirect нь `proxy.ts`-аас **өмнө** ажиллана (Next docs-ийн дараалал; runtime-д батлаагүй) → нэвтрээгүй хэрэглэгч хуучин URL → шинэ URL → `/login?redirect=<шинэ pathname>`; `proxy.ts:19` redirect param-д **query-г оруулдаггүй** (`pathname` л) тул `?tab=…` login-ийн дараа алдагдана — нэгтгэсэн URL `?tab=` хэрэглэвэл login redirect-д query хадгалдаггүй (жижиг алдагдал) |
| X-3 | `x-pathname` header = `pathname` (query-гүй) | `proxy.ts:25-27` | `(guarded)/layout.tsx` gate-үүд (quiz-taker, compliance, on_leave) **path**-аар шийддэг → tab-д query ашиглавал эдгээр gate-д нөлөөгүй (сайн). Харин **шинэ path** (жишээ `/briefings`, `/me`) нэмбэл `isQuizTakerAllowedPath` allowlist-д автоматаар **нэмэгдэхгүй** (хориглогдоно — зөв) |
| X-4 | Quiz-taker allowlist `/quiz/**` бүхлээр нээлттэй, crossword/wordsearch `manage|bank|report` зориуд хаалттай | `quiz-taker-guard.ts:44-62` | PC-01/02/03 нь crossword/wordsearch админ агуулгыг `/quiz/**` дор оруулбал route-level gate-ийн **давхар хамгаалалт суларна** (`quiz:take`-only хэрэглэгч `/quiz/manage?tab=crossword` URL-д route gate-аар нэвтэрнэ; зөвхөн page-level `requirePermission` үлдэнэ). Хэрэв `*:manage` page gate алдвал (WS-002 төрлийн 500) өмнөх хаалт байхгүй |
| X-5 | Compliance gate нь зөвхөн `/quiz`, `/quiz/**`-г чөлөөлнө | `(guarded)/layout.tsx:46-61` | `/quiz/report` аль хэдийн чөлөөлөгдсөн; PC-01-ээр crossword/wordsearch тайлан `/quiz/report` дор нүүхэд compliance-locked хэрэглэгчид (manage эрхгүй тул тэр ч байхгүй) нөлөөгүй |
| X-6 | `revalidatePath("<хуучин route>")` — **хуучин path-д** хэвээр бичигдсэн бол нэгтгэсэн хуудас кэшээс шинэчлэгдэхгүй | `grep revalidatePath` | PC бүрт "revalidate" жагсаалтыг доор заасан; redirect болсон path-ийг revalidate хийх нь no-op. Нэгтгэсэн хуудасны path (`/quiz/manage`) нэмж revalidate хийх шаардлагатай |
| X-7 | on_leave хэрэглэгч `(guarded)` дотор `/my-profile` руу redirect (удирдлага биш бол) | `(guarded)/layout.tsx:28-32` | Нэгтгэлд нөлөөгүй (path-based) |
| X-8 | Мэдэгдлийн link-үүд (grep `link:`): `/my-profile` ~37, `/tasks/{id}` 9, `/meetings/{id}` ~9, `/quiz` 5, `/leave` 4, `/requests/{id}` 3, `/letters/{id}` 3, `/evaluations/{id}` 3, `/hr/change-requests` 2, `/feed` 2, `/evaluations/360/my` 2, `/surveys`, `/meetings`, `/hr`, `/announcements/{id}`, `/quiz/live/{id}`, `/crossword/attempts/{id}`, `/wordsearch/attempts/{id}` | `server/**` | PAGE_CONSOLIDATION-ийн жагсаалттай **таарна**. `notifications.link` DB-д хадгалагдсан тул `/hr/change-requests`, `/evaluations/360/my` redirect **байнга** байх ёстой |

## 1. Нэгтгэх саналууд

---
### PC-01 — Тоглоомын тайлан → `/quiz/report`
**Дүгнэлт: Зөвлөе** (хамгийн бага эрсдэл; нэмэлт нөхцөл жижиг).
- **Нотолгоо:** `/quiz/report` аль хэдийн `crossword`/`wordsearch` tab, ижил огнооны шүүлт, `getCrosswordReport`/`getWordSearchReport`-ийг дууддаг (`QuizReportClient.tsx:8-9,77-85`). `QuizCrosswordTab` нь `ByCrosswordTable`/`ByEmployeeTable`-ийг **импортлоно** (`QuizCrosswordTab.tsx:8-10`) — standalone хуудасны хүснэгт, leaderboard (`getCrosswordLeaderboard` `CrosswordReportTables.tsx:64`), 4 KPI карт, гарчгаар хайлт бүгд tab-д **аль хэдийн байна**. Өөрөөр хэлбэл "нэгтгэх" = 2 `page.tsx` + 2 `*ReportClient` устгах (хэмжээ M биш S). 
- **Алгассан боломж (жагсаалтад нэмэх):**
  1. Tab харагдах нөхцөл: `getCrosswordTabAvailability` нь **submitted attempt 0 бол tab-ыг нууна** (`crossword-report.ts:62-78`). Standalone хуудас хоосон өгөгдлөөр ч (EmptyState) нээгддэг; `?tab=crossword` redirect-ээр орсон `crossword:manage`-тай хэрэглэгч (0 оролдлого) `combined` tab-д унана, тайлбаргүй. Шийдэл: tab-ыг manage эрхтэй бол үргэлж харуулах эсвэл redirect-ийн default fallback-ийг мэдэгдэх.
  2. "Тор/puzzle удирдах руу буцах" холбоос (`crossword/report/page.tsx:18`, `wordsearch/report/page.tsx:18`) — `/quiz/report`-д `/quiz` руу л буцах (`quiz/report/page.tsx:25-28`) → tab доторх "удирдах" холбоос нэмэх.
  3. Standalone `getCrosswordReport` → `requirePermission("crossword:manage")`; **`/quiz/report` page gate = `getQuizReport` (session-only scope)** → crossword/wordsearch tab-ыг **сервер action** (`requirePermission`) хамгаалж байгаа (нотолсон: `crossword-report.ts:91`, `wordsearch-report.ts:90`) тул эрхийн нөлөө алга. Tab-ийн `isSelf` үед `availability.crossword`=false (`resolveReportScope` self → availability-д crossword хамаарахгүй, шууд `getCrosswordTabAvailability` дуудаж manage шалгана) → OK.
- **Эрх:** өөрчлөлтгүй (нотолсон). Page-level gate: standalone нь `/forbidden`-ийг crossword:manage-гүй хэрэглэгчид өгдөг, `/quiz/report` бүгдэд нээлттэй — гэхдээ tab нуугдсан тул өгөгдөл гарахгүй. WS-002 (`/wordsearch/report` 500) нэгтгэлээр **алга болно** (бонус).
- **URL хэрэглээ (хуучин → хаана):** `/crossword/report` → sidebar `sidebar.tsx:152`; `/wordsearch/report` → `sidebar.tsx:161`. Код доторх `href=`/`router.push`/`redirect(`/`revalidatePath(`/`notify(` **0** (grep). `/quiz/report` ← `quiz/page.tsx:36`. Mobile drawer ижил sidebar. Мэдэгдлийн link хамаарахгүй.
- **Хүндрэл:** (a) `activeTab` нь `useState("combined")` (`QuizReportClient.tsx:76`) — `?tab=` уншихад `useSearchParams` + Suspense хэрэгтэй; (b) tab URL-д орсон ч `availability`-д байхгүй tab-д орвол `tabs[]`-д байхгүй `activeTab` → `cache[activeTab]` харуулна, tab товч үгүй (invalid state) — default fallback заавал; (c) `quiz:take`-only хэрэглэгч `/crossword/report` → proxy/layout → `/quiz` (өмнө ч ийм) — OK; (d) X-4 нөлөөгүй (тайлан аль хэдийн /quiz дор).
- **Нөхцөл:** `?tab=` синк + invalid tab fallback; sidebar `Тайлан` (2) хасах (PC-04 хамт); tab-д "удирдах" холбоос.

---
### PC-02 — Тест/тоглоомын "удирдах" жагсаалтууд → `/quiz/manage` tab
**Дүгнэлт: Нөхцөлтэй** (PC-04-ийн sidebar ашиг PC-02 **шаардахгүйгээр** авч болно).
- **Нотолгоо / хүндрэх:**
  1. **Хуудасны gate өөр:** `/quiz/manage` = `requirePermission("quiz:manage")` (`quiz/manage/page.tsx:12`), `crossword/manage` = `crossword:manage`, `wordsearch/manage` = `wordsearch:manage`. Нэгтгэсэн page-ийн gate OR + tab-ийн `PermissionGate`; `getQuizzes()` зэрэг data fetch **tab-аар lazy** (3 жагсаалтыг `Promise.all` eager татвал эрхгүй tab-ын action `requirePermission` throw → try/catch).
  2. **X-4:** crossword/wordsearch админ жагсаалт `/quiz/manage` дор → `isQuizTakerAllowedPath` (`/quiz/` prefix) зөвшөөрнө. Page-level gate л үлдэнэ.
  3. **Хуучин хуудасны `Шинэ …` товчны газар:** PageHeader `actions` (page.tsx сервер) — tab-аар өөр товч гарах тул PageHeader-ийг client/tab-aware болгох (`PageHeader` server component-д `actions` дамжуулдаг).
  4. **Redirect/код лавлагаа (бүгдийг жагсаав):**
     - `redirect("/crossword/manage")` — `crossword/manage/[id]/page.tsx:22` (алдаа үед), `wordsearch/manage/[id]/page.tsx:22`.
     - `router.push("/crossword/manage")` — `CrosswordDetailClient.tsx:84` (устгасны дараа), `PuzzleDetailClient.tsx:113`.
     - Breadcrumb `href: "/crossword/manage"` — `crossword/manage/new/page.tsx:25`, `CrosswordDetailClient.tsx:139`, `wordsearch/manage/new/page.tsx:29`, `PuzzleDetailClient.tsx:165`.
     - `crossword/report/page.tsx:18`, `wordsearch/report/page.tsx:18` (PC-01-ээр устна).
     - Quiz: `redirect("/quiz/manage")` `quiz/manage/live/new/page.tsx:22,32`, `[id]/page.tsx:23`; `router.push("/quiz/manage")` `QuizForm.tsx:283`, `QuizDetailClient.tsx:107`; `<Link href="/quiz/manage">` `QuizForm.tsx:1017`; breadcrumb `QuizDetailClient.tsx:117`.
     - `revalidatePath("/crossword/manage")` ×8 `crossword.ts` (290,383,599,637,719,883,921,962), `revalidatePath("/wordsearch/manage")` ×8 `wordsearch.ts` (297…), `revalidatePath("/quiz/manage")` `quiz.ts` ×5, `quiz-live.ts:195`. **Хуучин path revalidate хийсэн ч нэгтгэсэн `/quiz/manage` ямар ч нөлөөгүй болох эрсдэл**: crossword/wordsearch action-д `/quiz/manage` revalidate нэмэх шаардлагатай (эсвэл `router.refresh()`).
     - Мэдэгдлийн link: `crossword/manage` `wordsearch/manage` хамаарахгүй (нотолсон).
  5. Бүх tab-аар "тусдаа `…/manage/new`, `[id]`" route хэвээр → redirect source `/crossword/manage` (яг) тул `[id]` pattern-тэй зөрчилдөхгүй (config `source` яг таарна).
- **Эрх:** нөлөө — "quiz:manage-гүй, crossword:manage-тай" хэрэглэгчийн default tab = crossword; sidebar `/quiz/manage` цэг `permission:"quiz:manage"` тул OR болгох (`anyPermission`) заавал.
- **Нөхцөл:** gate OR + tab-ийн per-tab fetch (lazy); `?tab=` default нь хэрэглэгчийн эрхтэй эхний tab; бүх `revalidatePath` + breadcrumb/redirect-ийг шинэчлэх; X-4 нөхөх (allowlist-д `/quiz/manage?tab=` нөлөөгүй гэдгийг page-level тестээр батлах).

---
### PC-03 — Асуултын сангууд (3)
**Дүгнэлт: Зөвлөхгүй (A хувилбар)**; **B (sidebar-д нэг цэг, хуудас хэвээр) Зөвлөе** — PC-04-д давхцана.
- **Шалтгаан:** (1) Өгөгдөл/форм өөр (quiz: ангилал+зураг+`CategoryManager` 280; crossword: асуулт→үг; wordsearch: үг). (2) Server page бүр **eager fetch** хийдэг — `getCategories`+`getQuestions({page:1,pageSize:20})` (`quiz/bank/page.tsx:15-18`), crossword/wordsearch бас; нэг хуудсанд 3-ыг `Promise.all` татвал эрхгүй tab-ын action throw; lazy tab-д page-level initial props загвар (SSR initial) эвдэрнэ → client fetch + skeleton шаардана. (3) `QuizBankClient` 541 мөр state (хайлт/хуудаслалт/ангилал/dialog) tab солиход **алдагдана** (unmount) — шүүлт мартагдана. (4) `router.refresh()` (`WordSearchBankClient.tsx:359,369`) нэгтгэсэн page-ийн бүх eager props-ийг дахин татна.
- **Алгассан боломж (A хийвэл):** Excel загвар татах 3 API (`/api/{quiz|crossword|wordsearch}/import-template`) хэвээр (route өөрчлөгдөхгүй, нотолсон); `revalidatePath("/quiz/bank")` ×10 `quiz-questions.ts` + `quiz-import.ts:196`, `/crossword/bank` ×5, `/wordsearch/bank` ×5 — redirect болсон path-ийг revalidate no-op → кэш шинэчлэгдэхгүй. Код дахь `href`/`router.push` `…/bank`: **0** (зөвхөн sidebar + revalidate).
- **Эрх:** gate 3 өөр `*:manage` (`getMyPermissions().includes`), нэг page-д OR+tab.
- **X-4:** crossword/wordsearch bank `/quiz/bank` дор орвол quiz-taker route gate-ээр нээлттэй болно.
- **B-д:** зөвхөн sidebar — хөнгөн, тохиромжтой.

---
### PC-04 — Sidebar: 3 тоглоомын бүлэг → "ТЕСТ, ТОГЛООМ"
**Дүгнэлт: Нөхцөлтэй** (бага эрсдэл; PC-01/02/03 шаардахгүйгээр хийж болно).
- **Нотолгоо:** `sidebar.tsx:123-166` 9 цэг; `restrictedMode`/`quizTakerMode`/`complianceLocked` нь `navGroups`-ийг бүтнээр нь орлуулдаг (`sidebar.tsx:344-352`) тул бүлэг нэгтгэхэд эдгээр горимд нөлөөгүй (нотолсон). `canSee` (`sidebar.tsx:224-229`) зөв ажиллана.
- **Нөхцөл / алдаж болох зүйл:**
  1. **Active-state:** `item.href==="/quiz"` нь зөвхөн `/quiz/bank`, `/quiz/manage`-г хасдаг (`sidebar.tsx:240`). "Тайлан" цэгийг `/quiz/report` руу нэмбэл **"Миний тест" + "Тайлан" зэрэг active** болно → `/quiz/report`-г хасалтад нэмэх.
  2. **Эрх:** `/quiz/report` одоо sidebar-д байхгүй, **бүх хэрэглэгчид нээлттэй** (scope=self, `quiz-report.ts:36-45`). Sidebar-д "Тайлан" (permission-гүй) нэмбэл ажилтан бүрийн цэсэнд шинэ цэг гарна (өгөгдөл self scope — аюулгүй, UX шийдвэр). Эсвэл `anyPermission` (hr:read | quiz:manage | crossword:manage | wordsearch:manage) — тэгвэл self хэрэглэгч "Тайлан" товчоор (`/quiz`) л орно.
  3. Нэгтгэсэн "Удирдах"/"Асуултын сан" цэгийн `permission` нэг утгатай байж болохгүй → `anyPermission: ["quiz:manage","crossword:manage","wordsearch:manage"]`; `href` нь static `/quiz/manage` бол зөвхөн crossword:manage-тэй хэрэглэгчийг `/quiz/manage` (quiz:manage шаарддаг) → `/forbidden` руу явуулна. PC-02/03 батлагдаагүй үед "нэг бүлэгт 9 цэг, нэр ялгах" хувилбар л аюулгүй; эс бөгөөс href-ийг эрхээр динамикаар сонгох.
  4. Badge-ууд href-тэй холбоотой → өөрчлөгдөхгүй (`sidebar.tsx:247-256`). Mobile drawer ижил `navGroups` (`app-shell.tsx:45-50`).
- **URL:** өөрчлөлтгүй. Код лавлагаа: зөвхөн `sidebar.tsx`.

---
### PC-05 — `/settings/*` нэгдсэн дэд цэс (layout)
**Дүгнэлт: Зөвлөе** (жижиг нөхцөлтэй).
- **Нотолгоо:** `/settings` нь `"use client"` хуудас, **gate-гүй**, карт бүр `usePermissions()`-ээр шүүгдэнэ (`settings/page.tsx:50-62`). Дэд хуудас өөр gate: `values:manage` (`values/page.tsx:8`), `review:manage` (`competencies`), `badge:manage` (`badges`), `/vision` → `guard(getVision())` = `organizations:update` (`daily-briefing.ts:373`), `/safety-briefings` → `safety:manage|:unit` (`daily-briefing.ts:323`). Хуудсууд хэв маягаараа ялгаатай (`<h1>` vs `PageHeader`, `max-w-3xl`) — layout нэмэхэд харагдах нийцэл засна.
- **Алгассан боломж:** "Тохиргоонд хандах эрх байхгүй" (`settings/page.tsx:77`) — layout-д эрхгүй хэрэглэгчид хоосон дэд цэг → index хуудас хэвээр байх.
- **URL хэрэглээ:** `/vision`: `settings/page.tsx:18`, `daily-briefing.ts:246` `revalidatePath("/vision")`; `/safety-briefings`: `settings/page.tsx:42`, `daily-briefing.ts:309` `revalidatePath`; `/settings/values`: `settings/page.tsx:10`, `PostComposer.tsx:374` (текст), `org-values.ts:163,210,250,273`; `/settings/badges` `badges.ts` ×6; `/settings/competencies` `review-competencies.ts` ×4. `notify()` link 0. **`revalidatePath("/vision")`, `("/safety-briefings")`-ийг шинэ path болгож заавал солих.**
- **Эрх:** өөрчлөлтгүй (нотолсон).
- **Хүндрэл:** layout server бол `getMyPermissions()`, client бол `usePermissions()`. Mobile дээр "sidebar дотор sidebar" → horizontal tab/select. `daily-briefing` модал `/vision` route-д холбоогүй (grep: нэг ч лавлагаа байхгүй).
- **Нөхцөл:** revalidate 2 мөр + redirect; PC-27-тай хамт ХАБЭА-ийн байршил шийдэх.

---
### PC-06 — Модулийн тохиргоог `/settings` руу
**Дүгнэлт: Зөвлөхгүй** (баримтын санал зөв).
- (1) 6 цэгийн эрх өөр (`kpi:manage`, `okr:manage`, `leave:manage(:unit)`, `hr:write`, `schedule:manage` ×2) — `SETTINGS_CARDS` нэг `permission|anyPermission` дэмждэг тул боломжтой ч (2) PC-07/08/16/17 нь ижил ашгийг (цэг −6) tab-аар өгнө → давхар. (3) `/okr/manage` нь зөвхөн тохиргоо биш — **Зорилгын шатлал + мөчлөг** (`okr/manage/page.tsx:41-58`), `/kpi/manage` нь KPI утга гараар оруулах (`enterKpiValue`, `kpi.ts:255`) — өдөр тутмын үйлдэл, модулиас салгах нь товшилт нэмнэ. Хуудас устахгүй тул алдагдах боломж 0.

---
### PC-07 — OKR 4 хуудас → `/okr` tab
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `/okr`, `/okr/my`, `/okr/manage` бүгд `searchParams.cycle`-ийг **серверээр** уншина; `/okr/report` нь `OkrReportClient`-д `initialCycleId` өгч мөчлөгийг client state-ээр удирдана. `/okr/manage` дахь `OkrTreeView` (`hasManage, showAddRoot`) нь `/okr`-ийн `hasManage` үетэй ижил (`okr/page.tsx:50-58` vs `manage/page.tsx:46-54`) → давхардал бодит.
- **🔴 Эвдэх алдаа:** `CycleSelect` нь `router.push(\`${pathname}?cycle=${v}\`)` (`CycleSelect.tsx:29`) — **`?tab=`-г устгана**. Мөчлөг солих бүрт default tab руу буцна → `tab` параметрийг хадгалж засах заавал.
- **Алгассан боломж:** (a) `/okr/my`-ийн `alignmentOverride`/`newObjectiveLevel="user"` props, 3 тусдаа `OkrTreeView` section (`my/page.tsx:62-103`); (b) **Мөчлөг үүсгэх зам:** `/okr/manage` мөчлөггүй үед ч `OkrCycleManager`-г харуулдаг, харин `/okr` ба `/okr/my` мөчлөггүй бол зөвхөн EmptyState → "Мөчлөг" tab мөчлөггүй үед ч харагдахгүй бол **эхний мөчлөг үүсгэх зам алдагдана**; (c) `OkrCycleManager` `router.refresh()` (`OkrCycleManager.tsx:34,119`).
- **Эрх:** `/okr/manage` `requirePermission("okr:manage")` → tab `PermissionGate`; mutation action-ууд `okr:manage` (`okr.ts:453,484`) → UI gate алдвал ч өгөгдөл аюулгүй. Sidebar "OKR тайлан" `anyPermission` (hr:read, okr:manage(:unit)) — page gate-гүй self scope бүгдэд (tab нээлттэй, UX шийдвэр).
- **URL / revalidate:** sidebar-аас бусад `href`/`router.push`/`redirect` **0**. `revalidatePath("/okr")` бүх action-д дуудагддаг (`okr.ts:473…1037`), `/okr/my` ×12, `/okr/manage` ×3 → нэгтгэсэн `/okr` аль хэдийн revalidate хийгддэг (**эрсдэлгүй**). `notify`: OKR-д 0.
- **Хүндрэл:** server-driven tab (идэвхтэй tab-ын өгөгдөл л татах), client Tabs-аар бүгдийг eager татахгүй. `OkrTreeView` 390 + `OkrDialogs` 427 state tab солиход алдагдана.
- **Нөхцөл:** CycleSelect-д tab хадгалах; "Мөчлөг" tab мөчлөггүй үед харагдах; server-driven tab; sidebar OKR хасалт (`sidebar.tsx:242`) цэвэрлэх.

---
### PC-08 — KPI 3 хуудас → `/kpi` tab
**Дүгнэлт: Зөвлөе**
- **Нотолгоо:** `/kpi`, `/kpi/report` нь client component (`MyKpiClient`, `KpiReportClient`) — `PeriodPicker`-ээр client-д server action дуудна, URL query ашигладаггүй (grep `router.push|usePathname` 0) → `?tab=` зөрчилдөхгүй. `/kpi/manage` нь server дээр `listKpiDefinitions`+`getKpiScopeOptions` татна (`manage/page.tsx:20-23`; `listKpiDefinitions` `kpi:manage` шаарддаг `kpi.ts:88`) → tab-аар **conditional** fetch (эс бөгөөс энгийн хэрэглэгчид `/kpi` throw). `getKpiReport` өөрөө scope шийднэ (`kpi.ts:432-433`) → page gate байхгүй ч өгөгдөл scope-оор хязгаарлагдсан.
- **Эрх:** Тайлан tab-ыг sidebar-тай адил `anyPermission` харуулах эсэх нь UX шийдвэр (self scope бүгдэд). Тохиргоо = `kpi:manage`.
- **URL:** код лавлагаа зөвхөн `kpi.ts` `revalidatePath("/kpi")` ×4, `("/kpi/manage")` ×3 (`kpi.ts:160,208,243`). Dashboard/бусад `/kpi` холбоос **байхгүй**. `notify`: 0.
- **Нөхцөл (жижиг):** sidebar active хасалт (`sidebar.tsx:241`); хоёр tab-ын `PeriodPicker` state tab солиход мартагдана.

---
### PC-09 — Үнэлгээ: `/evaluations` + `/evaluations/dashboard` + `/my-evaluations`
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `/evaluations` нь `requireSession` + `getEvaluations()` + `getActiveEmployeesForEval()`; эрхгүй хэрэглэгчид `requireAnyPermission` throw → `ok:false` → `evalList=[]` (хоосон жагсаалт, "Танд хамаарах үнэлгээ байхгүй") — `evaluations/page.tsx:27-34`. `/evaluations/dashboard` → `getEvaluationDashboard` ok:false үед `/forbidden` (`dashboard/page.tsx:11`). `/my-evaluations` session-only; `getMyEvaluationHistory` (`performance-evaluations.ts:960`) бүх хэрэглэгчид. Гурван хуудас бүгд **server-rendered** (жагсаалт 165 мөр, миний 286 мөр page-д логик + `MyEvalTrendChart`).
- **Алгассан боломж (шалгах жагсаалтад нэмэх):** (a) `InitiateEvaluationDialog` нь `PageHeader actions`-д (`canManage` үед) — tab-д очих товчийн байршил; (b) **`/evaluations/[id]` дэх "Буцах" холбоос зөвхөн `canManage` үед** (`evaluations/[id]/page.tsx:42-52`) — ажилтан (мэдэгдлийн `link: /evaluations/{id}` ×3-аар орсон) буцах холбоосгүй; нэгтгэсний дараа `?tab=mine` рүү буцах холбоос нэмэх боломж; (c) Mobile карт/хүснэгт хоёр хувилбар (`DataCardField`) — аль алиныг нь tab-д хэвээр.
- **Эрх:** Жагсаалт/Тайлан = `evaluation:manage(:unit)`; Миний = session. **Sidebar:** одоо `/evaluations` цэг `anyPermission` manage (`sidebar.tsx:179`) — нэгтгэсэн цэг **бүгдэд** харагдах ёстой (Миний tab) → цэсийн нэр/эрх өөрчлөх (ажилтан бүрт "Гүйцэтгэлийн үнэлгээ" шинээр гарна).
- **URL хэрэглээ:** `/evaluations`: `evaluations/[id]/page.tsx:46` (Буцах), `performance-evaluations.ts` `revalidatePath("/evaluations")` ×3 (369,644,757). `/evaluations/dashboard`, `/my-evaluations`: sidebar-аас бусад **0** (нотолсон) — харин `revalidatePath` **байхгүй** (өөрчлөлтийн дараа тайлан/миний харагдац кэшээс шинэчлэгдэх нь одоо ч `router.refresh`/dynamic render-ээс хамаарна; нэгтгэхэд `/evaluations` revalidate-д dashboard/миний-ийн data багтана — сайжрал). Notify `/evaluations/{id}` ×3 өөрчлөгдөхгүй. 🔴 `/evaluations/dashboard` нь `[id]`-тэй sibling static segment: redirect-гүй хуудас устгавал `[id]="dashboard"` гэж задарч `getEvaluationById("dashboard")` ажиллана (UUID биш — DB алдаа/`notFound`) → redirect заавал.
- **Хүндрэл:** `/evaluations/360/**` prefix-тэй: sidebar `item.href==="/evaluations"` нь `/evaluations/360`-г гар хасдаг (`sidebar.tsx:238`) — шинэчлэх. Dashboard нь график (recharts) → tab-д `next/dynamic`. Eager fetch сэрэмжлүүлэг: гурван tab-ын өгөгдлийг нэг page-д татвал ажилтан бүрийн "Миний" tab дээр manager-only query throw/хоосон — tab-аар conditional.
- **Нөхцөл:** default tab = эрхээр (менежер → Жагсаалт, бусад → Миний); sidebar цэгийн эрх; redirect; `[id]` Буцах холбоос.

---
### PC-10 — 360°: `/evaluations/360` + `/evaluations/360/my`
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `/evaluations/360` page gate = `review:manage|review:manage:unit` else `/forbidden` (`360/page.tsx:8-10`); `/evaluations/360/[id]` ижил gate (`[id]/page.tsx:15-17`); `/my` бүгдэд (`getMyReviewAssignments`). Subject өөрийн үр дүн: `getReviewResult(subjectId)` `isSelfView` зөвшөөрнө (`review-report.ts:112`) → **сервер талд эрх бий**, гэхдээ `subjectId` (= `review_subjects.id`) олох **UI/action байхгүй** (зөвхөн manager-ийн `ReviewCycleDetailClient.tsx:253`). "Миний үр дүн" холбоос нэмэх = **шинэ server action** (`getMyReviewSubjects`) → "ач холбогдолтой цоорхой" боловч **нэгтгэлийн хүрээнээс гарсан шинэ ажил**.
- **🔴 Алдаж болох зүйл:** `/evaluations/360/my` нь `[id]`-тэй sibling static segment → хуудас устгаад redirect тавихгүй бол `[id]="my"` гэж ажиллаж `getReviewCycleById("my")`. **Notify link `/evaluations/360/my` ×2** (`review-cycles.ts:716,791`) → redirect **байнга** байх ёстой (DB-д хадгалагдсан).
- **URL хэрэглээ (бүгд):** `/evaluations/360/my`: `ReviewFormClient.tsx:61` (`router.push`), `:68` (Link), `review-take.ts:262` (`revalidatePath`), notify ×2 (дээр), sidebar. `/evaluations/360`: `ReviewResultClient.tsx:49`, `ReviewCycleDetailClient.tsx:373` (Link), `ReviewCyclesClient.tsx:59,125` (`/evaluations/360/${id}`), `review-cycles.ts:402,796,834` (`revalidatePath`).
- **Эрх:** `/evaluations/360` page gate-ийг **ангид болгох** (одоо non-manager → `/forbidden`) — tab `Мөчлөгүүд` зөвхөн manage; `getReviewCycles` өөрөө эрх шалгадаг эсэх (`review-cycles.ts`) — page-д хийж буй `getMyPermissions` шалгалт нь үүнийг давхардуулж байгаа, tab-д дахин хэрэглэх.
- **Нөхцөл:** redirect `/360/my`→`/360?tab=my` (query-тэй, notify-д зориулж байнгын); `ReviewFormClient` буцах холбоосыг шинэчлэх; "Миний үр дүн"-г тусад нь шинэ action-тай ажил болгож хэмжээ M гэж үнэлэх; sidebar `/evaluations/360` хасалт (`sidebar.tsx:239`).

---
### PC-11 — Даалгавар: `/tasks/my|assigned|unit` → `/tasks` tab
**Дүгнэлт: Нөхцөлтэй** (өдөр тутмын гол модуль — хамгийн олон хуурамч-эвдрэлийн цэгтэй).
- **Нотолгоо:** `/tasks` index **байхгүй** (`tasks/page.tsx` үгүй). `/tasks/my` = `requireSession`+`getMyTasks`; `/tasks/assigned` = `guard(getAssignedByMe())` — `getAssignedByMe` **зөвхөн `requireSession`** (`tasks.ts:232`) → sidebar `tasks:assign`-тай ч route бүгдэд нээлттэй (баримттай тохирно); `/tasks/unit` = `getUnitTasks` → `requirePermission("tasks:assign")` throw → catch → `/forbidden` (`tasks.ts:308`, `unit/page.tsx:9-14`). Tab component-ууд client state: `MyTasksTabs` `useState(defaultTab)` + `search/priority/overdueOnly` (`MyTasksTabs.tsx:146-149`) → scope tab × status tab (tab доторх tab).
- **🔴 Эвдрэх газрууд (код дээр нотолсон):**
  1. **`OverdueModal`** (`components/shared/OverdueModal.tsx:27-30,44`): `KNOWN_TASK_PAGES=["my","assigned","new"]` (**"unit" алга — одоогийн нуугдмал алдаа**), `isSuppressed = pathname === "/tasks/my" || isTaskDetail`, `targetHref=…"/tasks/my"`. `/tasks` index болох үед `pathname==="/tasks"` нь `isSuppressed` биш → **хугацаа хэтэрсэн даалгаврын modal үндсэн даалгаврын жагсаалт дээр шинээр гарна** (одоо `/tasks/my` дээр нуугдаж байсан). `startsWith("/tasks/")` нь `/tasks`-д false. → суппрессийг `/tasks` + `?scope` дээр шинэчлэх; `targetHref` redirect-ээр ажиллана.
  2. **`revalidatePath`** `tasks.ts`: `/tasks/assigned` ×5, `/tasks/my` ×5, `/tasks/unit` ×5 (мөр 609,667-669,727-730,778-781,841-844,894-897) — нийт 15 — **нэгтгэсэн `/tasks`-д `revalidatePath("/tasks")` огт байхгүй** → нэгтгэсний дараа бүх жагсаалт (submit/approve/return/cancel/extend) **кэшээс шинэчлэгдэхгүй**. Заавал `/tasks` нэмэх (эсвэл бүгдийг нь солих).
  3. `/tasks/[id]` breadcrumb 3 хувилбар (`tasks/[id]/page.tsx:106-115`): `from==="unit"`, assignedTo/assignedBy тохируулсан href — `/tasks/unit`, `/tasks/my`, `/tasks/assigned`; `UnitTasksTabs.tsx:77` `?from=unit`. Redirect ажиллана ч **tab/scope хадгалагдахгүй** (`/tasks?scope=unit` болгох).
  4. `NewTaskForm.tsx:130,316` `router.push("/tasks/assigned")`; `new/page.tsx:15` breadcrumb; `assigned/page.tsx:20` `/tasks/new`.
- **Static segment эрсдэл:** `my|assigned|unit|new` бүгд `[id]`-тэй sibling → redirect-гүй бол `[id]="my"`; **Мэдэгдлийн `/tasks/{id}` ×9 өөрчлөгдөхгүй** (нотолсон), харин `OverdueModal.tsx:44` `"/tasks/my"` redirect шаардана.
- **Алгассан боломж:** `/tasks/assigned` нь `batches.length===0` үед `EmptyState` (tab-гүй) — нэгтгэхэд "Даалгавар өгөөгүй" tab-аас "Даалгавар өгөх" товч (одоо PageHeader `PermissionGate tasks:assign`); `BatchList` (187 мөр, batch задлах), `UnitTaskStats` (188, "Статистик" 4-р tab), `isWide` scope (нэгж/өргөн).
- **Эрх:** "Өгсөн" tab одоо **эрхгүй хэрэглэгчид нээлттэй** (route gate-гүй) — нэгтгэхэд `tasks:assign` gate-д оруулбал **шинэ хязгаарлалт** (өмнө `tasks:assign`-гүй хэрэглэгч хуучин даалгавар өгсөн түүхээ `/tasks/assigned` дээр харж чаддаг байж магадгүй, тухайлбал эрх нь хасагдсан менежер) — шийдвэр шаардлагатай; ил гарах эрсдэл **байхгүй** (өөрийн өгөгдөл).
- **Хүндрэл:** 3 server fetch (`getMyTasks`+`getAssignedByMe`+`getUnitTasks`) — `getUnitTasks` throw → conditional + server-driven `?scope=`; nested tab state; 570+432 мөр `/tasks/[id]` хуудас хэвээр.
- **Нөхцөл:** дээрх 1-4 заавал; redirect бүх 3 + `?from=` хадгалах; `tasks:assign` gate-ийн бодлого батлах.

---
### PC-12 — `/tasks/new` → drawer
**Дүгнэлт: Нөхцөлтэй** (PC-11-тэй хамт; бие даан бол ашиг бага).
- **Нотолгоо:** `new/page.tsx` → `guard(getAssignableUsers())` = `requirePermission("tasks:assign")` (`tasks.ts:116`) → хэрэглэгчдийн **бүтэн жагсаалт** хуудсанд server-д татагдана. Drawer болговол `/tasks` (бүх хэрэглэгч) дээр энэ жагсаалтыг татах ёсгүй → **drawer нээгдэх үед client-аас action дуудах** (эсвэл `tasks:assign` үед л fetch) — өөрөөр бүх ажилтны `/tasks` бүр том payload + throw.
- `NewTaskForm` 322 мөр: `router.push("/tasks/assigned")` (амжилт, `NewTaskForm.tsx:130`) + `onCancel` (`:316`) + `hasNoUnit` (scope "none") тусгай UI + файл хавсралт (`attachmentUrl`, `serverActions.bodySizeLimit 6mb` — drawer-д ижил). `?new=1` deep link: `redirect("/tasks/new")` → `/tasks?new=1`.
- **Алгассан боломж:** `hasNoUnit` анхааруулга; хэрэглэгч сонгох "бүгдийг сонгох" + хайлт; `description` талбар; амжилтын дараа "Өгсөн" tab-д шилжих (одоо `/tasks/assigned`).
- **Эрх:** `tasks:assign` (сервер action давхар). **URL лавлагаа:** `/tasks/new`: `assigned/page.tsx:20` ×1. **Notify:** 0.
- **Хүндрэл:** drawer + жижиг дэлгэц + урт форм; form state (react-hook-form) drawer хаагдахад алдагдана (draft); `Sheet`-ийг `?new=1` URL-тэй синк.

---
### PC-13 — Хурал: `/meetings` + `/meetings/dashboard`
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `/meetings/dashboard` нь **server `searchParams` (`startDate`,`endDate`,`unitId`)** + `loading.tsx` skeleton + `guard(getMeetingDashboard)` (`meeting:manage|meeting:evaluate`, `meetings.ts:1400-1405`). `MeetingDashFilters.push` нь **`/meetings/dashboard?…` гэж hard-code** (`MeetingDashFilters.tsx:100`) → нэгтгэхэд `?tab=report` алдагдана ба хуучин path руу буцаж redirect-ийн давхар цикл үүсч болно. `/meetings` page 161 мөр: `getMeetings()`, `canManage`.
- **Алгассан боломж:** `dashboard/loading.tsx` (page-level skeleton — tab content-д Suspense fallback болгох), 6 график (`MonthlyTrendChart`…), `MeetingDashFilters` (unit dropdown, огнооны `blur` push).
- **Эрх:** Тайлан = `meeting:manage|meeting:evaluate`; `/meetings` бүгдэд. Нэгтгэсэн page gate OR биш — **tab-аар**; `meeting:evaluate`-only хэрэглэгч Тайланд ордог (`canManage`=meeting:manage үед "Шинэ хурал").
- **URL:** `/meetings/dashboard`: `MeetingDashFilters.tsx:100` ×1 (+ sidebar). `[id]` sibling: `dashboard` static segment → redirect заавал. `revalidatePath("/meetings")` ×3 (`meetings.ts:164,238,714`) → тайлан кэш (нэгтгэсэн page) шинэчлэгдэнэ (сайжрал; одоо dashboard revalidate **байхгүй**). Notify `/meetings/{id}` ×9, `/meetings` ×1 өөрчлөгдөхгүй.
- **Нөхцөл:** `MeetingDashFilters` URL-ийг `tab` хадгалах; Suspense fallback; sidebar `/meetings` хасалт (`sidebar.tsx:237`).

---
### PC-14 — `/meetings/new` → dialog
**Дүгнэлт: Зөвлөе** (жижиг, бие даасан).
- **Нотолгоо:** `NewMeetingForm` 125 мөр, 4 талбар, амжилтад `router.push("/meetings/${id}")` (`NewMeetingForm.tsx:30`) — dialog болгоход ижил. `EditMeetingDialog` аль хэдийн dialog (156 мөр) → нэг `MeetingFormDialog` хоёуланд нь тохиромжтой. Gate `guard(requirePermission("meeting:manage"))` (`new/page.tsx:7`) → `/meetings`-д `canManage` үед товч (одоо `canManage` аль хэдийн тооцдог `meetings/page.tsx:20`).
- **URL лавлагаа:** `/meetings/new`: `meetings/page.tsx:34` ×1; `new/page.tsx:14` breadcrumb. Static sibling `new` vs `[id]` → redirect (`/meetings/new` → `/meetings?new=1`) заавал. Notify: 0.
- **Нөхцөл (жижиг):** `?new=1` deep-link-ийг dialog нээх; эрхгүй хэрэглэгч `?new=1` гараар → no-op (server action `meeting:manage` давхар).

---
### PC-15 — Амралт: `/leave` + `/requests` + `/calendar` + `/balances` → `/leave` tab
**Дүгнэлт: Нөхцөлтэй** (нөхцөл заавал; page-gate засвар нь серверийн action-ыг өөрчилнө).
- **Нотолгоо — эрх (баримтыг баталж, шалтгааныг тодорхойллоо):** `/leave` = `getMyLeaveEntitlement`+`getMyLeaveRequests` (session). `/leave/requests` = `guard(listLeaveRequests())` → `requirePermission("hr:write")` (`annual-leave.ts:315`). `/leave/calendar` = `guard(Promise.all([getLeaveCalendarData, getCalendarOrgUnits, **getYearlyLeaveStats**]))` — эхний 2 нь `hr:read|leave:read:unit` (`:781,1575`) **харин `getYearlyLeaveStats` нь зөвхөн `requirePermission("hr:read")`** (`:1458`) → `leave:read:unit`-only хэрэглэгчийн `/leave/calendar` `/forbidden` болох **бодит шалтгаан энэ** (page gate биш, нэг action). `/leave/balances` = `getAllLeaveBalances` `hr:read|leave:read:unit` (`:940`) → энэ нь `leave:read:unit`-д **ажиллана** (баримтад "хоёул forbidden" гэснээс balances нь action-аар зөв; access-matrix-ийн `manager.a` үр дүнг давхар шалгах). "Page gate-ийг sidebar-тай нийцүүлэх" гэдэг нь **`getYearlyLeaveStats`-д unit scope нэмэх** (service-layer өөрчлөлт, зөвхөн tab-аар шийдэгдэхгүй).
- **🔴 Алдаж болох зүйл:** Бүх tab-ын өгөгдлийг нэг `page.tsx`-д `guard(Promise.all([...]))`-ээр eager татвал **энгийн ажилтан** `/leave` нээхэд `listLeaveRequests` (`hr:write`) throw → `guard` → **`/forbidden`** руу чиглэнэ (ердийн хэрэглэгчийн "Миний амралт" эвдэрнэ). Tab-аар **conditional / server-driven (`?tab=`)** fetch заавал.
- **Алгассан боломж (код дээр):** (a) `/leave/requests` нь хүсэлтүүдэд байгаа **бүх жилийн баярыг** урьдчилж татна (`requests/page.tsx:11-18`, `orgHolidaysByYear`) — preview-д; (b) `/leave/balances` `GrantLeaveDialog` (310 мөр, шууд олгох) + `orgHolidays` (`balances/page.tsx:6-12`); (c) `/leave/calendar` `initialYear/Month` + `initialYearlyStats` (сервер дээр `new Date()`-аар) — tab-д timezone-д суурилсан; (d) breadcrumbs "Ээлжийн амралт › Календарь/Хүсэлтүүд/Үлдэгдэл" (`calendar/page.tsx:22-25` г.м.) алдагдана.
- **URL хэрэглээ (бүгд):** `/leave` href: breadcrumbs ×4 (`requests/calendar/balances/holidays page`); `/leave/requests|calendar|balances` код лавлагаа **0** (зөвхөн sidebar). `revalidatePath("/leave","layout")` ×6 (`annual-leave.ts:561,691,755,1257,1298,1445`) + `public-holidays.ts:90` — **layout-түвшинд тул нэгтгэсэн `/leave` хуудсыг ч автоматаар шинэчилнэ (эрсдэлгүй, сайн)**. Notify `/leave` ×4 өөрчлөгдөхгүй. **Static sibling:** `/leave/requests|calendar|balances` нь `[id]`-гүй (leave-д dynamic segment байхгүй) → redirect шаардлагатай ч 404 эрсдэл хэт том биш.
- **Хүндрэл:** `LeaveCalendarClient` 418 + `LeaveTimeline` 241 + `LeaveRequestsTable` 558 → lazy; U-08 өөрчлөлт нөлөөлнө; sidebar-ийн `/leave` active хасалт (`sidebar.tsx:239`) 5 path.
- **Нөхцөл:** server-driven tab (conditional fetch); `getYearlyLeaveStats` unit scope; default tab (HR → Хүсэлтүүд: **амралт батлах товшилт +1** — role-default tab); breadcrumb; `/leave` index "Миний амралт" ганц tab-тай хэвээр ажилтанд.

---
### PC-16 — Амралтын дүрэм + баяр → "Тохиргоо" tab
**Дүгнэлт: Нөхцөлтэй** (PC-15-аас хамаарна; бие даан бол `/leave/settings` дор л).
- **Нотолгоо:** `/leave/rules` нь server `searchParams.unitId`-ээр data татна (`rules/page.tsx:12-23`) ба `OverlapRulesClient` **`router.push("/leave/rules")` / `router.push(\`/leave/rules?unitId=…\`)` hard-code** (`OverlapRulesClient.tsx:31-32`) → tab-д `tab=settings&s=rules` алдагдана. `/leave/holidays` нь `?year=` + **простой `<a href="/leave/holidays?year=…">`** ×2 (`holidays/page.tsx:31,38`) (full reload) → tab-д `tab`/`s` алдагдана. Гурван параметр (`tab`, `s`, `unitId|year`) зэрэг удирдах URL загвар шаардана.
- **Эрх:** `rules` page-д **gate код байхгүй** — зөвхөн `guard(getOrgUnitsForRules())` (action-ийн эрх `leave:manage|:unit` ёстой; sidebar-ийн `anyPermission` тэнцэх эсэхийг `leave-rules.ts` шалгах — баталгаажуулаагүй), `holidays` = `requirePermission("hr:write")` + `redirect("/forbidden")`. Нэгтгэсэн "Тохиргоо" tab-ын sub-tab бүр өөрийн gate-тэй.
- **URL хэрэглээ:** `revalidatePath("/leave/rules")` ×3 (`leave-rules.ts:415,473,494`) — **`"/leave","layout"` биш** → нэгтгэсэн `/leave?tab=settings`-ийг server revalidate хийхгүй (client `router.refresh()` ашиглаж байгаа тул (`OverlapRulesClient.tsx:45,77,90`) практикт ажиллана, гэхдээ `revalidatePath("/leave","layout")` нэмэх нь аюулгүй). `public-holidays.ts:90` аль хэдийн layout. Org үүсэхэд баяр seed (`organizations.ts`) — нөлөөгүй. Notify: 0.
- **Нөхцөл:** `<a href>`-г `Link`/tab-aware, `router.push` URL-д `tab`,`s` хадгалах; `revalidatePath("/leave","layout")` нэмэх.

---
### PC-17 — Цагийн хуваарь 4 хуудас → `/work-schedule` tab
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** Бүх 4 хуудас/action `schedule:manage` (`work-schedule.ts:67-199`, `monthly-schedule.ts:201-576`) — эрхийн нөлөө алга (нотолсон), гэхдээ `listActiveShiftTypes` `hr:read|hr:read:unit|hr:write|schedule:manage` (`work-schedule.ts:78`) ба `listPositionShiftAssignments`/`assignShiftToPosition` `hr:write|schedule:manage` (`:250,323,350`) → `hr:write`-тай хэрэглэгч action-ыг дуудаж чадна (UI-аас зөвхөн sidebar-аар нуугдсан; ил гарах эрсдэл бага, нэгтгэхэд tab-ын gate-ыг `schedule:manage`-аар хадгалах).
- **🟡 Алгассан/өөрчлөгдөх боломж:** (a) **`/work-schedule` (index) одоо "Цагийн төрөл" CRUD** — proposal "Сарын хуваарь default tab" гэснээр **`/work-schedule` URL-ийн агуулга солигдоно** (bookmark: `/work-schedule` → "Цагийн төрөл" байсан, одоо "Сарын хуваарь"). (b) `monthly` нь **PNG (`html2canvas`) + XLSX экспорт** (`MonthlyScheduleClient.tsx:246-302,380-387`) — DOM ref-аас зураг авдаг тул tab/layout (өргөн, `overflow`) өөрчлөгдөхөд хэмжээ/хэв алдагдаж болно; (c) `monthly` ба `report` хоёулаа **ижил 2 fetch** (`getScheduleOrgUnits`+`getRotatingPositions`) — merged page-д нэг удаа; (d) `ScheduleReportTabs` нь `useState` tab ("monthly|matrix") → tab доторх tab; (e) breadcrumbs "Нүүр › Цагийн хуваарь › …" (`positions/monthly/page.tsx`) алдагдана.
- **URL хэрэглээ:** sidebar-аас бусад код лавлагаа: **`revalidatePath("/work-schedule")` ×3 (`work-schedule.ts:111,138,165`) + `("/work-schedule/positions")` ×1 (`:243`)** — нэгтгэсэн `/work-schedule` аль хэдийн revalidate хийгддэг (эрсдэлгүй); `/hr/[id]` `EmployeeShiftTab` нь `work-schedule` **action** импортлоно, route биш (нөлөөгүй). Notify: 0.
- **Нэр давхцал:** `/work-schedule/positions` ("Албан тушаалын тохиргоо") vs `/positions` — tab нэр "Албан тушаалаар (ээлж)" болгож ялгах.
- **Нөхцөл:** index агуулга солигдохыг батлах; экспортын DOM-ийн regression тест; shared fetch; default tab=monthly.

---
### PC-18 — HR: `/hr` + `/hr/dashboard` + `/hr/children` + `/hr/change-requests` → `/hr` tab
**Дүгнэлт: Нөхцөлтэй** (ач өндөр, гэхдээ **query/эрх/drilldown-ийн 4 заавал нөхцөл**).
- **Нотолгоо — эрх:** `/hr` = `getEmployees()` `hr:read|hr:read:unit` (`employees.ts:28`); `/hr/dashboard` = `getHrDashboardData`+`getHrOrgUnitsForFilter` (hr:read(:unit)); `/hr/children` = `getOrgChildrenData` (`hr:read|children:read:unit`); `/hr/change-requests` = `listPendingChangeRequests` (`hr:write`). **🔴** `children:read:unit`-only хэрэглэгч (sidebar-д "Хүүхдийн бүртгэл" харагддаг) `/hr`-ийн eager `getEmployees()`-д FORBIDDEN → `guard` → `/forbidden` — нэгтгэсэн page default tab ба eager fetch эрхээр байх ёстой; sidebar item `anyPermission` `["hr:read","hr:read:unit","children:read:unit","hr:write"]` болгож **ил гарах биш, харин түгжигдэх** эрсдэл.
- **🔴 Query-param / drill-down (нотолсон, алгассан боломж):**
  1. HR dashboard-ийн **шүүлт server `searchParams`** (`orgUnitId`,`gender`,`dateFrom`,`dateTo`, `dashboard/page.tsx:25-37`) ба `HrDashboardFilters` `router.push("/hr/dashboard?…")` hard-code (`HrDashboardFilters.tsx:103`) → `?tab=dashboard` алдагдана.
  2. **Графикийн drill-down:** `EducationBarChart.tsx:65` `router.push("/hr?educationLevel=…")`, `UnitHorizontalBarChart.tsx:50` `router.push("/hr?orgUnitId=…")` — **одоо `/hr` page эдгээр query-г огт уншдаггүй** (`HrPage` `searchParams` үгүй; `EmployeesTable` `unitFilter` нь local `useState`; grep `educationLevel` → зөвхөн chart) = **одоогийн ажиллахгүй drill-down**. Нэгтгэсний дараа `/hr?orgUnitId=…` нь default (Ажилчид) tab руу очиж "ажиллаж байгаа мэт" харагдах боловч шүүлт бодитоор хэрэгжихгүй хэвээр — хэрэв U-05 tab-ууд шүүлт нэмбэл `orgUnitId`/`educationLevel`-ийг `EmployeesTable`-д хэрэгжүүлэх **шинэ ажил**.
  3. Children: `ChildrenFilter` `router.push("/hr/children?orgUnitId=…")` (`ChildrenFilter.tsx:19`), Excel экспорт `/api/hr/children/export?type=minor|adult${unitQs}` (`children/page.tsx:40-41`, API route өөрчлөгдөхгүй) — `unitQs` нь query-ээс; tab-д `orgUnitId` хадгалах.
  4. `children/page.tsx` **325 мөр логик page-д** (метрик/топ тооцоо серверт) + `dashboard/page.tsx:74` ↔ `children/page.tsx:92` харилцан холбоос (tab болсноор алга болно).
- **URL хэрэглээ:** `/hr/dashboard` (`children/page.tsx:92`, `HrDashboardFilters.tsx:103`), `/hr/children` (`dashboard/page.tsx:74`, `ChildrenFilter.tsx:19`), `/hr/change-requests` (`change-requests/page.tsx` breadcrumb `/hr`, `employee-change-requests.ts:744` revalidate, **notify link ×2 `:192,378`**), `/hr` (`EmployeeForm.tsx:240,525`, `[id]/page.tsx:89`, drill-down ×2, `employee-change-requests.ts:746`). `revalidatePath("/hr/change-requests")`, `("/hr/children")`, `("/hr")` ×1 тус бүр (`employee-change-requests.ts:744-746`) — `/hr` аль хэдийн; өөр action-ууд `/hr/${userId}` л revalidate хийдэг тул **нэгтгэсэн `/hr`-ийн Ажилчид/Дашбоард tab-ын өгөгдөл хүүхэд/чөлөө/албан тушаалын өөрчлөлтийн дараа шинэчлэгдэх нь одоогийнхоос өөрчлөгдөхгүй** (одоо `/hr/dashboard`-г ч revalidate хийдэггүй).
- **Static sibling:** `/hr/dashboard|children|change-requests|new` нь `/hr/[id]`-тэй sibling → redirect-гүй бол `[id]="dashboard"` → "ажилтан олдсонгүй". **Notify `/hr/change-requests` ×2 (DB-д хадгалагдсан)** → config redirect байнга.
- **Sidebar:** badge (`hrPendingCount`) `href==="/hr/change-requests"`-д хамаарсан (`sidebar.tsx:247`) → tab badge-д шилжүүлэхдээ `app/(app)/layout.tsx:114-126` count-ийг tab-д дамжуулах; `/hr` active-ын гар хасалт (`sidebar.tsx:233-236`).
- **Хүндрэл:** dashboard 16 компонент/2157 мөр eager server render + Ажилчид (`EmployeesTable` 866) → tab-аар conditional; `useSearchParams` chart-ууд Suspense шаарддаг (Next 16 build-д "missing Suspense" алдаа).
- **Нөхцөл:** дээрх 4; эрхээр default tab + conditional fetch; sidebar anyPermission; redirect (query-тэй, байнгын).

---
### PC-19 — `/hr/[id]/edit` → `/hr/[id]` дотор
**Дүгнэлт: Зөвлөхгүй** (баримтын "татгалз/хойшлуул" санал зөв).
- **Шалтгаан (нотолсон):** `hr/[id]/page.tsx` аль хэдийн хүнд (21 query, SP-01); `EmployeeForm` 532 мөр/25 талбар нь `/hr/new`-тэй **нэг форм** — edit-ийг тусгаарлавал `new` хуудас ба edit горимын хоёр орчин (хуудас vs tab) тус тусдаа засвар. `EmployeeForm` амжилтад `router.push("/hr")` (edit: `EmployeeForm.tsx:240`) / `/hr/${id}` (new: `:244`) + `router.refresh()` — `?edit=1` горимд буцах зам өөрчлөх. Эрх: `hr:write` page-д `guard(requirePermission(...))` (`edit/page.tsx:9`) vs `[id]` page (`hr:read`) → `?edit=1`-ийг `hr:write`-гүй хэрэглэгч гараар бичвэл тайлан горим идэвхжихгүй байх server-side шалгалт хэрэгтэй (UI-аас гадна) — **шинэ нэмэлт gate**.
- **URL:** `/hr/${id}/edit`: `EmployeesTable.tsx:151`, `[id]/page.tsx:97`. Нэмэлт зүйл: `revalidatePath(\`/hr/${userId}\`)` аль хэдийн edit-ийг хамруулна. Notify: `/my-profile` (хамаарахгүй).

---
### PC-20 — Хэрэглэгч (`/users`) ↔ Ажилтан (`/hr`)
**Дүгнэлт: Нөхцөлтэй — зөвхөн A хувилбар; B/C Зөвлөхгүй** (бизнес шийдвэргүйгээр).
- **Нотолгоо:** `/users/[id]/edit` дахь `AssignmentsSection` нь **HR профайлтай хэрэглэгчид аль хэдийн read-only** (`canEditAssignment = superAdmin || !hasHrProfile`, `users/[id]/edit/page.tsx:41`) — тиймээс "нэгж/албан тушаал оноох 2 зам" давхцал нь **зөвхөн профайлгүй хэрэглэгч ба super-admin**-д л бодит (баримт үүнийг дурдаагүй). Гол давхцал үлдэх нь "хүн үүсгэх": `/hr/new` (users+profile) vs `/users/new` (users л).
- **A-д:** шинэ ажил бага (U-05 tab-ууд нь `getEmployees`-д "профайлгүй/нэгжгүй" шүүлт — `getEmployees` одоо `employee_profiles`-д суурилсан эсэхийг шалгах; профайлгүй хэрэглэгч `/hr`-д **харагдахгүй** байж магадгүй → тэр tab өгөгдлийн эх сурвалж өөрчлөх, жижиг биш).
- **B/C-ийн эрсдэл (нотолсон):** `UserForm` org сонгох (super-admin, `organizations` prop `users/new/page.tsx:8-9`), `users:create/update/toggle/list` 4 эрх (`users.ts:51,104,127,276,450,488`) vs `hr:write` — **эрх зураглал өөр** (`users:*` бүхий дүр `hr:write`-гүй байж болно → `/users/new`→`/hr/new` redirect нь `hr:write`-гүй `users:create` эзэнд `/forbidden`); super-admin (org_id NULL) `/hr` профайл үүсгэхгүй; нууц үг/дүр оноох (`UserRolesSection` UI gate-гүй, `PasswordResetSection` зөвхөн `users:update`) `/hr/[id]`-д байхгүй.
- **URL лавлагаа:** `/users`: `UserForm.tsx:178,375`, `UsersTable.tsx:122`; `revalidatePath("/users")` `users.ts:262,438,472`, `/users/${id}/edit` `users.ts:439,563`, `assignments.ts:122,142,170`, `roles.ts:438,497`. Notify: `/users` 0.
- **Нөхцөл (A):** профайлгүй хэрэглэгчийн `/hr` харагдац; `/users/new` тайлбар; `/users/[id]/edit`-д "HR профайл руу" холбоос.

---
### PC-21 — Бүтцийн жижиг CRUD форм → dialog (8 хуудас)
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** Super-admin **`?org=` / `?parent=` query** бүх бүтцийн хуудсанд суулгасан: `units/page.tsx:21-27` (`orgParam`), `units/new/page.tsx:9-18` (`org`,`parent`), `unit-types/page` (`org`), `OrgUnitNode.tsx:156,163` (`/units/new?parent=…&org=…`, `/units/${id}/edit?org=…`), `UnitTypeTable.tsx:116`, `OrgPickerSelect` (`basePath`), `returnUrl` (`OrgUnitForm.tsx:75`, `UnitTypeForm.tsx:68`). Dialog болгоход `org`/`parent`-ийг dialog state-ээр дамжуулах (URL-аар биш) → super-admin "аль байгууллагад нэмж байна" алдах эрсдэл. `/organizations` нь super-admin-д зориулагдсан (organizations:*), жижиг форм биш (лого/брэнд өнгө upload, `OrganizationForm` 221 мөр) — dialog-д тохиромж **муу**.
- **Алгассан боломж:** `units/page.tsx` `export const dynamic="force-dynamic"` ба `Suspense`; нэгжийн мод "доор нэмэх" (`?parent=`) — dialog-д parent урьдчилан сонгогдох; `UnitTypeForm` `returnUrl`.
- **URL хэрэглээ:** `/positions` `PositionForm.tsx:108,180`, `PositionsTable.tsx:83`; `/positions/…/edit` `positions.ts:255` revalidate; `/units` `OrgUnitForm.tsx:75,80`, `org-units.ts:96,238`; `/units/types` `UnitTypeForm.tsx:68,73`, `unit-types.ts:13-14`; `/organizations` `OrganizationForm.tsx:83,214`, `OrganizationsTable.tsx:70`, `organizations.ts:137,210,211,244`. Notify 0. Static sibling `new` vs `[id]`: `/positions/new`, `/units/new`, `/organizations/new` → `[id]="new"`-тэй зөрчилдөх тул redirect заавал.
- **Зөвлөмж:** `positions`, `units/types` (энгийн) → **Зөвлөе**; `units` (parent/мод/org) **Нөхцөлтэй**; `organizations` → **Зөвлөхгүй** (dialog-д тохирохгүй).

---
### PC-22 — "Бүтэц" hub: `/units` + `/units/types` + `/positions`
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `/units` ба `/units/types` **`?org=`**-оор super-admin байгууллага сонгоно; `/positions` org param **байхгүй** (`getPositions()` session org) → нэг tab page-д org param хоёр tab-д хамаарахгүй/хамаарна (super-admin `/positions` харагдац өөр org-ыг сонгож чадахгүй) — tab-д org picker тууштай байхгүй бол **super-admin-д төөрөгдөл**. Gate: `/units` = `guard(...)` `units:list` (`org-units.ts:62`), `/units/types` = `getUnitTypes` **эрхгүй** (`unit-types.ts:19` — SEC-003 баталгаажлаа), `/positions` = `getPositions` guard (`positions:list`). `units/types/page.tsx` ч зөвхөн `requireSession` → tab gate нэмэх нь **шинэ хязгаарлалт** (`emp1` одоо 200) — санаатай засвар гэж тэмдэглэх.
- **URL:** `/units/types` `units/page.tsx:34` (typesHref), `UnitTypeForm.tsx:68,73`, `unit-types.ts:13`; `/positions` `PositionForm.tsx`, `PositionsTable.tsx`. Sidebar-д `/positions` цэг хасахад `positions:list`-тэй, `units:list`-гүй хэрэглэгч (жишээ HR) **хуудсанд хүрэх замгүй болно** → page gate OR (`units:list|unit-types:list|positions:list`) ба sidebar `anyPermission`.
- **Нөхцөл:** super-admin `?org=` tab-ууд даяар; OR gate; `/units/types` эрх (SEC-003) нэмэхээ тусад нь шийдэх.

---
### PC-23 — Зарлал: `/announcements` + `/announcements/manage`
**Дүгнэлт: Зөвлөе**
- **Нотолгоо:** `/announcements` = `requireSession`+`getMyAnnouncements`+`canManage` (`announcements/page.tsx:9-17`), "Удирдах" товч `:35`, "Үүсгэх" `:41`. `/announcements/manage` = `guard(requirePermission("announcement:manage"))` + `listManagedAnnouncements()` (`manage/page.tsx:24-26`), хүснэгт page дотор (186 мөр). `manage` нь `[id]`-тэй sibling static segment → redirect заавал (эс бөгөөс `[id]="manage"`).
- **Алгассан боломж:** manage хуудас `Intl.DateTimeFormat("mn-MN")` (`manage/page.tsx:17-21`) — формат стандарт зөрчсөн; tab-д шилжүүлэхдээ `formatDate`-д засах. Sidebar badge `unreadAnnouncementCount` `href==="/announcements"`-д хамаарсан (`sidebar.tsx:249`) — өөрчлөгдөхгүй.
- **Эрх:** Удирдах tab `announcement:manage`; `listManagedAnnouncements` өөрөө action-д шалгадаг эсэхийг баталгаажуулаагүй (page л gate хийж байна → tab-д fetch-ийг зөвхөн manage үед). Eager fetch хийвэл ердийн ажилтанд throw.
- **URL:** `/announcements/manage` код лавлагаа 0 (зөвхөн `announcements/page.tsx:35`, sidebar-д байхгүй). `revalidatePath("/announcements")` (`announcements.ts:266,532,791`) → нэгтгэсэн page-д аль хэдийн. Notify `/announcements/{id}` өөрчлөгдөхгүй. `new`/`[id]/edit` хэвээр.
- **Нөхцөл (жижиг):** conditional fetch; `?tab=manage`.

---
### PC-24 — Судалгаа: `/surveys` + `/surveys/manage`
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `/surveys` (20 мөр, `MySurveyList`), `/surveys/manage` = `requirePermission("survey:manage")` + `getSurveys()`. Active давхцал: sidebar `startsWith` — `/surveys/manage` дээр "Миний судалгаа" ч active (нотолсон: `/surveys` item-д хасалт байхгүй).
- **🔴 Revalidate цоорхой:** `survey.ts` create/update/delete нь **зөвхөн `/surveys/manage`** revalidate хийдэг (`:195,423-424,575`); publish/close нь `/surveys/manage` + `/surveys` (`:504-505,541-542`). Нэгтгэсэн `/surveys`-ийн "Удирдах" tab үүсгэх/засах/устгасны дараа **кэшээс шинэчлэгдэхгүй** (`router.push("/surveys/manage")` `SurveyForm.tsx:124`-ийн дараа `/surveys?tab=manage` хуучин жагсаалт) → `/surveys` revalidate нэмэх.
- **URL хэрэглээ:** `SurveyForm.tsx:124,262`, `SurveyManageClient.tsx:95,103,113`, `manage/[id]/report/page.tsx:25`, `manage/page.tsx:28`, `survey.ts` ×6; notify `/surveys` ×1 (`survey.ts:499`) өөрчлөгдөхгүй; `survey-take.ts:414` `/surveys`. `/surveys/manage/[id]` (dynamic) — `manage` static нь `[id]`-тэй зөрчилдөхгүй (`/surveys/[id]` зөвхөн `respond` child).
- **Эрх:** Удирдах tab `survey:manage`; Миний tab бүгд. `getSurveys()` throw → conditional.
- **Нөхцөл:** revalidate `/surveys`; redirect `?tab=manage`; sidebar-ийн `/surveys` active.

---
### PC-25 — Судалгааны дэлгэрэнгүй + тайлан tab
**Дүгнэлт: Нөхцөлтэй** (бага ашиг; **анонимчлалын эрсдэл** шалгах).
- **Нотолгоо:** Дэлгэрэнгүй = `requirePermission("survey:manage")` page-level (`[id]/page.tsx:20-24`); тайлан = **page-д gate байхгүй**, `getSurveyReport(id)` action (`survey-report`) ok:false → `/forbidden` (`report/page.tsx:17`). Тайлан (anon survey-д user_id хадгалагдаж тайланд задрахгүй) — дэлгэрэнгүй tab (targets/оролцогч) ба тайлан tab нэг page, нэг RSC payload-д орвол: **eager-ээр хоёуланг татаж client-д дамжуулбал anon судалгааны оролцогч ↔ хариулт холбох өгөгдөл нэг bundle-д** (одоо тусдаа page; шууд задрахгүй ч attack surface нэмэгдэнэ) → tab-аар **зөвхөн идэвхтэй tab-ыг server-д татах**.
- **URL:** `/surveys/manage/${id}/report`: `SurveyManageClient.tsx:103`, `survey.ts:424` revalidate (`/surveys/manage/${id}`). Static sibling `report`/`edit` `[id]` дор — dynamic `[id]` доторх static, зөрчилгүй. Redirect `/surveys/manage/:id/report` → `…/:id?tab=report` (config `:id` pattern хэрэгтэй; query pass-through).
- **Нөхцөл:** server-driven tab; тайлангийн gate (`survey:manage`) page-д давхар.

---
### PC-26 — Хүсэлтийн тайлан → `/requests` tab
**Дүгнэлт: Зөвлөе**
- **Нотолгоо:** `getRequestReport` нь `requireSession` + 3 түвшний scope (hr:read org / hr:read:unit / self) (`service-requests.ts:619-626`) — тайлан бүгдэд (self) нээлттэй. `/requests/report` нь `[id]`-тэй sibling → redirect заавал. Одоо `/requests` нь `getAssignedRequests+getMyRequests`-ийг татна; тайлан нь **lazy tab** (client `RequestReportClient` filters өөрөө).
- **URL:** `/requests/report`: `RequestListClient.tsx:257` ×1. `/requests` revalidate ×4 (`service-requests.ts:197,379,474,550`) аль хэдийн. Notify `/requests/{id}` ×3 өөрчлөгдөхгүй. Sidebar badge `/requests` хэвээр.
- **Нөхцөл:** тайланг eager биш lazy; `?tab=report`.

---
### PC-27 — ХАБЭА заавар + танилцсан тайлан → `/briefings` (шинэ)
**Дүгнэлт: Зөвлөхгүй** (PC-05-тай ХАБЭА-д зөрчил; ашиг бага).
- **Нотолгоо / эрсдэл:** (1) **Эрх таарахгүй:** `/briefings/report` = `requireSession` + дотор scope (`hr:read` > `briefing:report:unit` > `safety:manage` > self; `daily-briefing.ts:432-460`); `/safety-briefings` = `safety:manage|safety:manage:unit` (`:323`). Sidebar `anyPermission` ["hr:read","safety:manage","briefing:report:unit"]-д **`safety:manage:unit` байхгүй** → `safety:manage:unit`-only хэрэглэгч шинэ `/briefings` цэсгүй, ХАБЭА tab-д хүрэхгүй (одоо `/settings` картаар хүрдэг) = **функц алдагдана**. (2) **Query зөрчил:** `BriefingFilters.push` `router.push("/briefings/report?startDate…&unitId")` hard-code (`BriefingFilters.tsx:101`) → `?tab=` алдагдана; тайлан page server `searchParams`-тай (`report/page.tsx:9-35`). (3) `getBriefingReport` өгөгдөл буруу огноо дээр throw (`:439-445`, 90 хоног) — tab-д error boundary байхгүй бол бүх `/briefings` унана (одоо тайлан л). (4) `/settings` картаас ХАБЭА хасвал PC-05 layout-ийн дэд цэг дутуу.
- **URL:** `/safety-briefings`: `settings/page.tsx:42`, `daily-briefing.ts:309`; `/briefings/report`: `BriefingFilters.tsx:101`, sidebar. Notify 0. `/briefings` index шинэ route тул `isQuizTakerAllowedPath`-д автоматаар хориглоно (зөв).
- **Хөнгөн хувилбар:** зөвхөн sidebar "Танилцсан тайлан"-ийн нэрийг "Өдрийн танилцуулга" болгох; ХАБЭА `/settings` дор үлдээх (PC-05).

---
### PC-28 — "Миний ..." self-service hub
**Дүгнэлт: Зөвлөхгүй** (баримтын санал зөв).
- **Нотолгоо:** `/my-profile` нь `(guarded)`-аас **гадуур** (`app/(app)/my-profile/`), on_leave хэрэглэгчийн цорын ганц зөвшөөрөгдсөн хуудас (`(guarded)/layout.tsx:28-30`) ба quiz-taker allowlist-д (`quiz-taker-guard.ts:56`) — hub `(guarded)`-д байвал энэ хоёр горимд хаагдана. Мэдэгдлийн link ~37 `/my-profile` өөрчлөхөөргүй. Hub нь 6 модулийн өгөгдлийг нэг дор eager татвал (`getMyTasks`, `getMyKpi`, `getMyOkr`, `getMyEvaluationHistory`, `getMyLeave*`, `getMyShift`) page хүнд, мөн PC-07/08/09/11/15/17-ийн "Миний" tab-уудтай давхар. (Эрх: session; ил гарах эрсдэл байхгүй.)

---
### PC-29 — Crossword/Wordsearch кодын давхардал
**Дүгнэлт: Нөхцөлтэй** (хуудас/URL өөрчлөхгүй тул хэрэглэгчид аюул бага; архитектурын өөрчлөлт — CLAUDE.md "ask before architectural changes").
- **Нотолгоо:** `lib/crossword/audience.ts` ба `lib/wordsearch/audience.ts` 52/52 мөр (нормчилсны дараа ялгаа ~56 diff-мөр = нэршил, бүтэц ижил); `phase.ts` 21/22; action файлууд 5129 мөр (`crossword.ts` 1009 / `wordsearch.ts` 1119; `*-play` 809/841). **Тест:** `lib/**`-д unit тест бий (`generate.test`, `scoring.test`, `grading.test`, `import-parse.test`) — баримтын "тест үгүй байж болно" гэснээс **lib логикт хамгаалалт хэсэгчлэн байна**, харин UI/action/SSE-д **үгүй**.
- **Эрсдэл (нотолсон):** wordsearch нь `lib/wordsearch/emitter.ts` + `app/api/wordsearch/[id]/stream` (SSE) + `live-leaderboard.ts`, `word-progress.ts` — crossword-д **байхгүй** (асимметр) → "нийтлэг closeSweep/audience helper" нь зөвхөн тэгш хэсгийг хамрах, wordsearch-д SSE-ийн тусгай зан үйл (emitter in-process timer — `wordsearch/emitter.ts`) нэгтгэлд орох ёсгүй. `quiz-taker-guard.ts` ба `isQuizTakerAllowedPath` crossword/wordsearch `play|attempts` pattern-д суурилдаг — хуудас/URL өөрчлөхгүй тул нөлөөгүй. `revalidatePath` 2 модульд 8+8 — нийтлэг helper-д path-ийг параметр болгох.
- **Нөхцөл:** UI-ийн report/import (PC-01-тэй давхцана) хүснэгтийг эхэлж; серверийн close/audience нэгтгэлийг тестийн хамт; SSE хэсэг тусдаа.

---

## 2. Задлах саналууд (SP)

### SP-01 — `/hr/[id]` (EmploymentTab 1939 мөр, 21 query)
**Дүгнэлт: Нөхцөлтэй (Зөвлөе, нөхцөлтэйгээр).**
- **Нотолгоо:** `EmploymentTab.tsx` 1939 мөр / 48 `useState` (grep), `ExtraTab` 844, `FamilyTab` 814, `EducationTab` 575, `CompetencyTab` 536 (нийт 5723) — баримттай тохирно. `page.tsx` `Promise.all` ~21 query (`hr/[id]/page.tsx:53-74`); **зарим нь аль хэдийн эрхээр conditional** (`canReadSensitive`, `canWrite`, `canScheduleManage`) → "бүгд eager" гэснээс бага зэрэг дээр. `EmployeeDetailTabs` `<Tabs defaultValue="basic">` client state (`:91`).
- **Эрсдэл:** (1) Tab-ыг **дэд route** болговол (`/hr/[id]/employment`) `revalidatePath(\`/hr/${userId}\`)` ~30 дуудлага (`employee-details.ts` ×10, `employee-employment.ts` ×6, `employee-change-requests.ts:756` …) **зөвхөн яг тэр path-г** шинэчилнэ → дэд route-ууд шинэчлэгдэхгүй; `?tab=` (нэг route) аюулгүй; эсвэл `revalidatePath(..., "layout")`. (2) Tab бүрийг өөрийн өгөгдлөө татдаг болгоход `EmployeeDetailTabs`-ын props (одоо 21 prop) → Suspense/server component хил; `canWrite=false` `/my-profile`-ийн дахин ашиглалт (`EmployeeDetailTabs` `/my-profile` ашигладаг — баримт PC-28) эвдэж болно. (3) 1939 мөр задлах нь `onSaved→router.refresh` state-ийн гинжийг тасалж болзошгүй.
- **Нөхцөл:** `?tab=` (query) хэлбэр; `/my-profile`-тэй хамт regression.

### SP-02 — `QuizForm` (1025 мөр, 29 useState)
**Дүгнэлт: Нөхцөлтэй**
- **Нотолгоо:** `QuizForm.tsx` 1025 мөр, 29 `useState`; `new/page.tsx:6,33` ба `[id]/edit/page.tsx:6,48` хоёр газар ашиглана; `LiveSessionForm` 510 мөр тусдаа. Форм `router.push("/quiz/manage")` (`:283`), live эхлүүлэх `/quiz/live/${sessionId}` (`:335`).
- **Эрсдэл:** Wizard-д алхам хооронд **бүх state хадгалагдах** (нэг `useState` олонлог/`react-hook-form`-д шилжүүлэх — одоо 29 тусдаа state тул алхам component-ууд props drilling/Context шаардана); edit горим (`[id]/edit`) бүх алхмыг нэг дор шалгах; compliance/audience/schedule талбарын харилцан хамаарал (Quiz 5B compliance, scheduled auto-start) алхам хооронд шалгалт алдагдах. Нэгтгэхээс өмнө regression-тест (одоо UI тест үгүй).

### SP-03 — `/tasks/[id]` (page 432, `TaskActions` 570)
**Дүгнэлт: Зөвлөе** (эрсдэл бага, зөвхөн рефактор). Нотолгоо: `page.tsx` 432, `TaskActions.tsx` 570 (grep). Хуудас/URL өөрчлөхгүй. `startTask` (импортлогдоогүй) — зөвхөн баримтын мэдэгдэл, би дахин шалгаагүй.

### SP-04 — `/quiz/report` tab URL + dynamic import
**Дүгнэлт: Зөвлөе** (PC-01-д нэгтгэнэ). Нотолгоо: `useState<TabKey>("combined")` (`QuizReportClient.tsx:76`) — URL-д хадгалагдахгүй; `availability` хоосон tab-д `?tab=` fallback шаардлагатай (PC-01).

### SP-05 — `/hr/dashboard`
**Дүгнэлт: Нөхцөлтэй.** `getHrDashboardData` (`hr-dashboard.ts:156`) нэг том action (файл 1168 мөр) — "хэсэг бүрийг бие даасан Suspense card" болгоход **нэг action-ийг олон болгож тусад нь query хуваах** хэрэгтэй (M-ээс их, L). `EducationBarChart`/`UnitHorizontalBarChart` `useSearchParams` → Suspense заавал (PC-18 drill-down-ийн ажиллахгүй асуудалтай холбоотой).

### SP-06 — Чат (MessageArea 1173 / MiniChatWindow 1057)
**Дүгнэлт: Нөхцөлтэй (өндөр эрсдэл тул хойшлуулах).** Нотолгоо: `MiniChatWindow` аль хэдийн `ReactionBar`, `emoji-categories` **ба `message-utils`**-ийг (3 файл, `MiniChatWindow.tsx:26-31`) `chat/_components`-оос дахин ашиглана — баримт "ReactionBar, emoji-categories л" гэснээс бага зэрэг илүү. Мессеж SSE (`app/api/chat/stream`) + `ChatProvider` глобал — задалт нь realtime/typing/presence state-д нөлөөлнө; хуудас/URL өөрчлөхгүй.

---

## 3. Навигацийн асуудлууд (NV)

| ID | Баталгаажуулалт (код) | Дүгнэлт |
|---|---|---|
| NV-01 | Sidebar `href` 58 + Тохиргоо = 59 (grep) ✔; бүлэг хураагддаггүй (`sidebar.tsx` бүх `visibleItems` үргэлж render) ✔; header хайлт байхгүй ✔ | **Зөв.** Нэмэлт: `quizTakerMode`/`restrictedMode` өөр жижиг цэс |
| NV-02 | `icon: BarChart3` ×8, `Target` ×2 (grep ✔) | **Зөв** |
| NV-03 | Бүлгийн холимог — (`briefings/report` УДИРДЛАГА, `my-schedule`/`my-profile` ХҮНИЙ НӨӨЦ) ✔ | **Зөв** |
| NV-04 | "Миний X" нэршил тууштай бус ✔ | **Зөв** |
| NV-05 | `breadcrumbs` ашигласан файл **39** (grep ✔), `page.tsx` 122 (✔) → 83 дутуу | **Зөв** |
| NV-06 | `/quiz/report`, `/requests/report`, `/units/types` sidebar-д байхгүй ✔ | **Зөв** |
| NV-07 | `/quiz/{id}/result` 404 — `MyQuizList.tsx:121` href; route үгүй (`quiz/` page жагсаалтад `result` байхгүй ✔ — `[id]/take` л) | **Зөв** (нэгтгэлээс үл хамаарах засвар) |
| NV-08 | Tab URL-д: `EmployeeDetailTabs` `defaultValue` ✔, `QuizReportClient` `useState` ✔, `MyTasksTabs` `useState(defaultTab)` ✔, `ScheduleReportTabs` `useState` ✔; **нэмэлт:** `CycleSelect`, `HrDashboardFilters`, `MeetingDashFilters`, `BriefingFilters`, `OverlapRulesClient`, holidays `<a>` бүгд **`tab`-г хадгалдаггүй hard-code push** (§0 X + PC-07/13/16/18/27) | **Зөв, баримтаас илүү өргөн** — `TabbedPage` дэд бүтэц шаардлагатай ч дээрх 6 компонентыг тус тусад нь засах |
| NV-09 | `next.config.ts`-д `redirects` 0 ✔ | **Зөв.** Нэмэлт: static sibling `[id]` (`/tasks/my`, `/hr/dashboard`, `/evaluations/dashboard`, `/evaluations/360/my`, `/meetings/dashboard`, `/meetings/new`, `/requests/report`, `/announcements/manage`) redirect-гүй бол `[id]` гэж задарна; `proxy.ts:19` login-redirect query-г хадгалдаггүй |
| NV-10 | `/leave/calendar` — шалтгаан `getYearlyLeaveStats` hr:read (§PC-15), `/tasks/assigned` page gate-гүй (`getAssignedByMe` session) ✔, `/kpi/report`, `/okr/report` page gate-гүй (scope) ✔ | **Зөв, шалтгааныг тодруулав** (page биш action түвшин) |
| NV-11 | `/settings` gate-гүй, client component ✔ | **Зөв** |
| NV-12 | `header.tsx`-д хайлт/лого grep-д байхгүй ✔ (лого sidebar-д л) | **Зөв** (CLAUDE.md-тай зөрөх) |

---

## 4. Нэмэлт олдвор (баримтад огт байхгүй, нэгтгэхэд заавал анхаарах)

1. **`OverdueModal`** (`components/shared/OverdueModal.tsx:27-44`): `/tasks/my` hard-code + `KNOWN_TASK_PAGES` `unit` дутуу (одоогийн алдаа) → PC-11-ээр modal `/tasks`-д шинээр гарна.
2. **`CycleSelect`** (`okr/_components/CycleSelect.tsx:29`) `?tab` устгана → PC-07.
3. **Hard-coded filter push** (6 компонент, NV-08) → PC-13/16/18/27.
4. **Ажиллахгүй drill-down** (`EducationBarChart.tsx:65`, `UnitHorizontalBarChart.tsx:50` → `/hr?educationLevel|orgUnitId`; `/hr` query уншдаггүй) → PC-18.
5. **Revalidate цоорхой:** `tasks.ts` 15 дуудлага `/tasks/*` хуучин path (`/tasks` үгүй), `survey.ts:195,423,575` зөвхөн `/surveys/manage`, `leave-rules.ts` `/leave/rules` (layout биш), crossword/wordsearch `manage|bank` ×~34 — нэгтгэсэн path-д автоматаар шинэчлэгдэхгүй. **Сайн:** `okr.ts` (`/okr`), `kpi.ts` (`/kpi`), `annual-leave.ts` (`/leave` layout), `work-schedule.ts` (`/work-schedule`) аль хэдийн нэгтгэсэн path-ыг revalidate хийдэг.
6. **`users/[id]/edit` AssignmentsSection** HR профайлтай хэрэглэгчид аль хэдийн read-only (PC-20).
7. **Super-admin `?org=`** бүтцийн хуудсуудын бүх URL-д (PC-21/22).
8. **Quiz-taker allowlist** (`/quiz/**`) — PC-01/02/03 админ агуулгыг `/quiz/**` дор оруулбал route-gate-ийн давхар хамгаалалт суларна (§0 X-4).

---

## 5. Тоо

| Дүгнэлт | Тоо | ID |
|---|---|---|
| **Зөвлөе** | **8** | PC-01, PC-05, PC-08, PC-14, PC-23, PC-26 + SP-03, SP-04 |
| **Нөхцөлтэй** | **22** | PC-02, 04, 07, 09, 10, 11, 12, 13, 15, 16, 17, 18, 20(A), 21, 22, 24, 25, 29 + SP-01, 02, 05, 06 |
| **Зөвлөхгүй** | **5** | PC-03 (A), PC-06, PC-19, PC-27, PC-28 |

(PC-саналууд: 29 = Зөвлөе 6 + Нөхцөлтэй 18 + Зөвлөхгүй 5; SP 6 = Зөвлөе 2 + Нөхцөлтэй 4; NV 12 = бүгд "Зөв" (NV-08/09/10-д тодруулга).) PC-20 нь A-д Нөхцөлтэй, B/C-д Зөвлөхгүй; PC-03 нь A-д Зөвлөхгүй, B-д Зөвлөе.
