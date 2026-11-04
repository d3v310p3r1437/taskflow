# Модуль: Үгийн сүлжээ (crossword)

## 1. Зорилго
Байгууллагын ажилтнуудад зориулсан кирилл үсэгтэй үгийн сүлжээ (crossword) тоглоом. Админ асуулт/хариултын сан бүрдүүлж (гараар эсвэл Excel импорт), тор (5–30 × 5–30) үүсгэхэд сангаас асуулт автоматаар сонгогдож greedy алгоритмаар байрлана. Ажилтан бүртгэлийн фазад "Нэгдэх" дарж, тоглолтын фазад нэг удаа тоглож, оноо (суурь + хугацааны бонус) авна. Админ тайлан, тэргүүлэгчдийн жагсаалт хардаг. Тоглогчийн орох цэг нь `/quiz` хуудас (quiz модулийн `MyCrosswordList`).

## 2. Үйлдлүүд
**Админ (`crossword:manage`)**
- Асуултын сан: жагсаах/хайх (асуултын текстээр)/шүүх, үүсгэх, засах, идэвхгүй болгох/сэргээх, устгах (тор дээр ашиглагдаагүй бол).
- Excel импорт: загвар татах → файл сонгох → урьдчилан харах → импортлох.
- Тор: үүсгэх (гарчиг, хэмжээ, хүрээ, бүртгэлийн хугацаа), дахин үүсгэх (ноорог), нийтлэх, ноорог руу буцаах, "Тоглолт эхлүүлэх" (бүртгэлийг гараар хаах), хаах (идэвхтэй оролдлогыг автоматаар дуусгах), дахин нээх, устгах (ноорог, тоглосон хүнгүй).
- Тайлан: KPI карт, тор тус бүр, ажилтнаар, тор бүрийн тэргүүлэгчид; огнооны шүүлт.

**Ажилтан (зөвхөн session)**
- `/quiz` дээр өөрт оногдсон торыг харах, бүртгэлийн фазад нэгдэх, тоглолтын фазад тоглож эхлэх/үргэлжлүүлэх, илгээх, үр дүн + тэргүүлэгчдийг харах.

## 3. Бизнесийн дүрмүүд
**Хариулт / сан**
- Хариулт зөвхөн кирилл үсэг + зай/зураас (`/^[А-ЯЁӨҮа-яёөү\s-]+$/`), normalize = том үсэг, кирилл бусыг хасах; доод урт 2 — `src/lib/crossword/normalize.ts:5,6,12-14,16-30`.
- Асуулт ≤2000, хариулт ≤255 тэмдэгт; хариултын шалгалт Zod superRefine-д — `src/lib/validators/crossword.ts:6-15`. Сервер action давхар `validateAnswer` дууддаг — `src/server/actions/crossword-questions.ts:122-123,175-176`.
- Ангилал нь `quiz_categories`-ийг дахин ашиглана, org-д харьяалагдахыг шалгана — `crossword-questions.ts:126-134,186-194`.
- Устгалт: `crossword_placements.question_id` RESTRICT тул FK 23503-ыг барьж "идэвхгүй болгоно уу" гэж буцаана — `crossword-questions.ts:272-283`, `src/db/schema/crossword.ts:158-159`.
- Хариулт засагдвал тор дахь үг өөрчлөгдөхгүй; detail дээр `isStale` (answerNormalized ≠ word) анхааруулга — `src/server/actions/crossword.ts:528`, `CrosswordDetailClient.tsx:254-259`.

**Excel импорт**
- ≤10MB, magic bytes (ZIP/OLE2) шалгалт, MIME-д итгэхгүй — `crossword-import.ts:18,22-30,39-41`.
- Толгой: "Асуулт"/"question", "Хариулт"/"answer"; бусад багана үл тоомсорлоно — `src/lib/crossword/import-parse.ts:54-65`.
- ≤500 мөр (хэтэрвэл бүх файлыг татгалзана), алдааг ≤200-аар хязгаарлана — `import-parse.ts:9,13,120-123`; `crossword-import.ts:83-84,117-118`.
- Давхардсан хариулт (санд / файл дотор) зөвхөн анхааруулга, оруулна — `import-parse.ts:130-137`.
- Commit үед файлыг серверт дахин уншиж валидацилна, бүх insert нэг транзакцид — `crossword-import.ts:112-136`. Ангилал үргэлж `null` — `crossword-import.ts:127`.
- Загвар файлд formula injection-ээс хамгаалах `guardCell` — `src/app/api/crossword/import-template/route.ts:5-9`.

**Тор үүсгэх**
- Хэмжээ 5–30 (`z.coerce.number`), бүртгэлийн хугацаа заавал биш, хаах > нээх — `validators/crossword.ts:19-38`.
- audienceType ≠ "all" бол targetIds заавал — `validators/crossword.ts:30-32`; сонгосон хүрээнд идэвхтэй ажилтан байх ёстой — `crossword.ts:210-217`.
- Автомат сонголт: идэвхтэй, урт ≤ max(rows,cols) асуулт; ≥2 байх ёстой; targetCount = max(6, round(area/7)); preferredMaxLen = min(maxDim, max(4, round(√area·0.6))); эхлээд богино үгсээс санамсаргүй — `crossword.ts:23,150-187`, `src/lib/crossword/generate.ts:43-59`.
- Генератор: давхардсан үг алгасна, хэт урт алгасна, давтамжийн оноогоор эрэмбэлж эхний үгийг төвд хэвтээгээр, дараагийнхыг огтлолцлын тоо хамгийн их байрлалд (тэнцвэл seed-тэй санамсаргүй); байрлах дүрэм `canPlaceWord` (эхлэл/төгсгөлийн хөрш хоосон, перпендикуляр хөрш хоосон) — `generate.ts:95-127,139-264`. Дугаарлалт эхлэх координатаар (мөр, багана) — `generate.ts:278-282`.
- Байрласан + алгассан бүх асуулт `crossword_placements`-д (skipReason-той) — `crossword.ts:247-275`.
- Үүсгэгч автоматаар participant болно — `crossword.ts:243-245`.
- Тор + targets + participant + placements нэг транзакцид — `crossword.ts:219-277`.
- "all" audience-д `crossword_targets` мөр хадгалахгүй, динамикаар тооцно — `crossword.ts:99`, `src/lib/crossword/audience.ts:20-31,40-41`.

**Төлөв / фаз**
- `computeCrosswordPhase`: closed→closed, draft→draft, opensAt ирээдүйд→registration_not_started, closesAt өнгөрсөн→playing, бусад→registration — `src/lib/crossword/phase.ts:10-21`.
- Нийтлэхэд ≥1 байрласан үг шаардлагатай — `crossword.ts:557-563`.
- Дахин үүсгэх/устгах: зөвхөн draft ба attempt байхгүй — `crossword.ts:312-317,942-947`.
- "Тоглолт эхлүүлэх": зөвхөн published + registration фаз; `registration_closes_at = now()` — `crossword.ts:666-684`.

**Тоглох**
- Нэгдэх: published, фаз = registration, audience гишүүн; UNIQUE + onConflictDoNothing — `src/server/actions/crossword-play.ts:431-443`.
- Эхлэх: оролдлогогүй бол published + playing + participant шаардлагатай; оролдлоготой бол бүх gate-ийг алгасна (resume/already) — `crossword-play.ts:288-321,345-350`.
- Эхлэх транзакц: `pg_advisory_xact_lock(crosswordId:userId)` + crosswords мөрийг `FOR UPDATE` дахин уншиж closeCrossword-той mutual exclusion; цоож авсны дараах `txNow`-оор startedAt — `crossword-play.ts:328-399`.
- Нэг хэрэглэгч нэг оролдлого: UNIQUE(crossword_id, user_id) — `schema/crossword.ts:212`.
- Тоглох торонд үгийн үсэг илгээгдэхгүй, зөвхөн урт — `crossword-play.ts:480-516`.
- Оролт: ≤500 хариулт, утга ≤255 — `crossword-play.ts:29-35`.
- Дүгнэлт: үг бүтэн зөв бол үсгийн тоогоор кредит, хагас зөвд 0 — `src/lib/crossword/grading.ts:26-46`. Серверийн placement жагсаалтаар давтана (клиентийн илүү placementId үл тоомсорлоно).
- Оноо: base = round(зөв үсэг/нийт үсэг × 1000); par = үсэг×2 + үг×15 сек; bonus = base>0 ба elapsed≤par бол round(200×(1−elapsed/par)) — `src/lib/crossword/scoring.ts:5-11,24-44`. 0-д хуваахаас `totalLettersCount<=0` хамгаална — `scoring.ts:31-33`.
- Хугацаа серверийн `startedAt`-аас тооцно — `crossword-play.ts:575`.
- Илгээх: нөхцөлт UPDATE (`status='in_progress'`) claim + answers insert нэг транзакцид, давхар submit-д идемпотент — `crossword-play.ts:557-611`.
- Autosave: клиент 7с debounce / 15с maxWait / 3с throttle, visibilitychange/pagehide дээр flush; серверт `draft_answers` jsonb-д зөвхөн эзэмшигч + in_progress үед — `CrosswordPlayGrid.tsx:34-36,222-252`; `crossword-play.ts:644-653`. Мөн localStorage-д 500ms debounce — `CrosswordPlayGrid.tsx:50-70`.

**Хаах (close sweep)**
- Зөвхөн published; claim UPDATE published→closed, амжилтгүй бол шалтгааныг ялгана — `crossword.ts:742-767`.
- `draft_answers` хоосон биш in_progress оролдлогыг draft-аар дүгнэж `auto_finished=true`; хоосныг in_progress хэвээр үлдээнэ — `crossword.ts:796-807`.
- Нэг `UPDATE ... FROM (VALUES)` + 1000 мөрөөр хэсэглэсэн answers insert, бүгд нэг транзакцид — `crossword.ts:729,747-849`.
- Дахин нээх: closed→published — `crossword.ts:905-908`.

**Тайлан**
- avgScorePct = AVG(зөв үсэг/нийт үсэг ×100) (NULLIF-тэй); дундаж хугацаанаас auto_finished хасна — `crossword-report.ts:53-57`.
- Ажилтан <2 оролдлоготой бол `sufficient=false` — `crossword-report.ts:199`.
- Тэргүүлэгчид: оноо буурах, тэнцвэл хугацаа өсөх — `src/lib/crossword/leaderboard.ts:56-64`.

## 4. Төлөвийн шилжилт
Тор (`crosswords.status`):
| Аас → Руу | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (шинэ) → draft | crossword:manage | — | crossword.ts:223 |
| draft → published | crossword:manage | ≥1 байрласан үг | crossword.ts:550-566 |
| published → draft | crossword:manage | — (attempt шалгахгүй) | crossword.ts:619-624 |
| published → closed | crossword:manage | sweep-тэй, транзакц | crossword.ts:751-754 |
| closed → published | crossword:manage | — | crossword.ts:905-908 |
| draft → (устгах) | crossword:manage | attempt байхгүй | crossword.ts:942-949 |

Фаз (published дотор): registration_not_started → registration (opensAt хүрэхэд) → playing (closesAt хүрэх эсвэл "Тоглолт эхлүүлэх") — `phase.ts:10-21`, `crossword.ts:674-684`.

Оролдлого (`crossword_attempts.status`): (шинэ) → in_progress (`startCrosswordAttempt`, crossword-play.ts:393-396) → submitted (хэрэглэгч илгээх crossword-play.ts:588-592, эсвэл close sweep `auto_finished=true` crossword.ts:821-829).

## 5. Файлууд
- **Routes (pages):** `crossword/bank/page.tsx`, `crossword/manage/page.tsx`, `crossword/manage/new/page.tsx`, `crossword/manage/[id]/page.tsx`, `crossword/[id]/play/page.tsx`, `crossword/attempts/[id]/page.tsx`, `crossword/report/page.tsx` (бүгд `src/app/(app)/(guarded)/` дор).
- **API route:** `src/app/api/crossword/import-template/route.ts`.
- **Components:** bank: `CrosswordBankClient`, `QuestionFormDialog`, `ImportQuestionsDialog`, `DeleteQuestionButton`; manage: `CrosswordManageClient`, `CrosswordForm`, `CrosswordDetailClient`, `CrosswordPreview`; play: `CrosswordPlayGrid`; result: `CrosswordResultClient`; report: `CrosswordReportClient`, `CrosswordReportTables`.
- **Actions:** `src/server/actions/crossword.ts`, `crossword-play.ts`, `crossword-questions.ts`, `crossword-import.ts`, `crossword-report.ts`.
- **Validators:** `src/lib/validators/crossword.ts`.
- **Schema:** `src/db/schema/crossword.ts`.
- **Lib:** `src/lib/crossword/{audience,generate,grading,import-parse,leaderboard,normalize,phase,scoring,status}.ts` + тестүүд (`generate.test.ts`, `import-parse.test.ts`, `scoring.test.ts`).
- **Scripts:** `scripts/cleanup-crossword-instances.ts`.

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Гол багана | FK / cascade | Unique / index | org_id |
|---|---|---|---|---|
| crossword_questions | question, answer, answer_normalized, is_active, category_id, created_by | org CASCADE; category SET NULL; created_by RESTRICT | idx (org,cat), (org,active) | Тийм |
| crosswords | title, grid_rows/cols, status(draft/published/closed, CHECK байхгүй), audience_type, registration_opens/closes_at | org CASCADE; created_by RESTRICT | idx (org), (org,status) | Тийм |
| crossword_targets | crossword_id, user_id (snapshot, "all" үед хоосон) | crossword CASCADE, user CASCADE | UNIQUE(crossword,user) | Тийм |
| crossword_participants | crossword_id, user_id, joined_at (INSERT-only) | crossword CASCADE, user CASCADE | UNIQUE(crossword,user) | Тийм |
| crossword_placements | question_id, placed, row, col, direction, word, clue_number, skip_reason | crossword CASCADE; question RESTRICT | UNIQUE(crossword,question) | Тийм |
| crossword_attempts | started_at, submitted_at, score, base_score, time_bonus, correct/total_letters, status, draft_answers jsonb, auto_finished | crossword CASCADE, user CASCADE | UNIQUE(crossword,user); idx (org,user) | Тийм |
| crossword_answers | attempt_id, placement_id, submitted_word, is_correct | attempt CASCADE; placement RESTRICT | UNIQUE(attempt,placement) | Тийм |
Эх сурвалж: `src/db/schema/crossword.ts:21-246`. Status/audience-д CHECK constraint байхгүй тул `normalizeCrossword*` туслахууд — `schema/crossword.ts:11-16`, `src/lib/crossword/status.ts:4-8`.

## 7. Server action / API route
| Нэр | Зорилго | Эрх | org шүүлт | tx | revalidate |
|---|---|---|---|---|---|
| getCrosswordCategories | ангилал | crossword:manage | Тийм | — | — |
| getCrosswordQuestions | сан жагсаах | crossword:manage | Тийм | — | — |
| create/updateCrosswordQuestion | CRUD | crossword:manage | Тийм (+ангилал org) | Үгүй (нэг бичилт) | /crossword/bank |
| toggleCrosswordQuestionActive | идэвх | crossword:manage | Тийм | — | /crossword/bank |
| deleteCrosswordQuestion | устгах | crossword:manage | Тийм | — | /crossword/bank |
| previewCrosswordImport | урьдчилан харах | crossword:manage | Тийм | — | — |
| commitCrosswordImport | импорт | crossword:manage | Тийм | Тийм | /crossword/bank |
| createCrossword | тор үүсгэх | crossword:manage | Тийм | Тийм | /crossword/manage |
| regenerateCrossword | дахин үүсгэх | crossword:manage | Тийм | Тийм (attempt шалгалт tx-ээс гадна) | manage, manage/[id] |
| getCrosswords / getCrosswordDetail | унших | crossword:manage | Тийм | — | — |
| publishCrossword | нийтлэх + notify | crossword:manage | Тийм | Үгүй | manage, [id], /quiz |
| unpublishCrossword | ноорог руу | crossword:manage | Тийм | Үгүй | manage, [id] |
| startCrosswordPlay | бүртгэл хаах | crossword:manage | Тийм | Үгүй | manage, [id], /quiz |
| closeCrossword | хаах + sweep | crossword:manage | Тийм | Тийм | manage, [id], /quiz |
| reopenCrossword | дахин нээх | crossword:manage | Тийм | Үгүй | manage, [id], /quiz |
| deleteCrossword | устгах | crossword:manage | Тийм | Үгүй (нэг DELETE, cascade) | /crossword/manage |
| getCrosswordTargetOptions | хүрээний сонголт | crossword:manage | Тийм | — | — |
| getMyCrosswords | тоглогчийн жагсаалт | requireSession | Тийм + audience | — | — |
| joinCrossword | нэгдэх | requireSession + audience | Тийм | — | /quiz |
| startCrosswordAttempt | оролдлого эхлүүлэх | requireSession + participant | Тийм | Тийм (advisory + FOR UPDATE) | /quiz |
| getCrosswordPlayGrid | тор унших | requireSession + эзэмшигч | Тийм | — | — |
| submitCrosswordAnswers | илгээх | requireSession + эзэмшигч | Тийм | Тийм | /quiz |
| autosaveCrosswordAnswers | draft хадгалах | requireSession + эзэмшигч (WHERE) | Тийм | — | — |
| getCrosswordAttemptResult / getCrosswordAttemptLeaderboard | үр дүн | requireSession + эзэмшигч + submitted | Тийм | — | — |
| getCrosswordTabAvailability | /quiz/report таб | getMyPermissions ("*" эсвэл crossword:manage) | Тийм | — | — |
| getCrosswordReport / getCrosswordLeaderboard | тайлан | crossword:manage | Тийм | — | — |
| GET /api/crossword/import-template | Excel загвар | crossword:manage (403) | хамаарахгүй | — | — |

Аудит лог (`writeAuditLog`, fire-and-forget): crossword.created/regenerated/published/unpublished/play_started/closed/reopened/deleted (`crossword.ts:279,372,568,626,686,851,910,951`), crossword_question.created/updated/toggled/deleted/imported.

## 8. Background / цагийн ажил / lazy check
- Background job, SSE байхгүй. Фаз нь хүсэлт бүрт `computeCrosswordPhase`-ээр тооцогдоно (цаг хүрэхэд автоматаар шилжинэ, мэдэгдэлгүй) — `phase.ts`.
- "Close sweep" нь админ "Хаах" дарахад синхрон ажиллана (lazy биш) — `crossword.ts:731-892`.
- Клиент autosave таймер — `CrosswordPlayGrid.tsx:222-252`.
- Гараар ажиллуулах устгалын скрипт: `scripts/cleanup-crossword-instances.ts` (--dry-run / readline "yes" / --confirm).

## 9. Мэдэгдэл
| Хэзээ | Хэнд | Байршил |
|---|---|---|
| Нийтлэх | audience-ийн бүх хэрэглэгч ("all" бол org-ийн бүх идэвхтэй) | crossword.ts:582-597 (link `/quiz`) |
| Тоглолт гараар эхлүүлэх | нэгдсэн хэрэглэгчид | crossword.ts:699-717 |
| Хаах үед автоматаар дуусгагдсан | тухайн тоглогч | crossword.ts:865-881 (link `/crossword/attempts/{id}`) |
Бүгд `actorId` дамжуулна, `void (async…)()` fire-and-forget. Бүртгэлийн хугацаа автоматаар дуусахад (registrationClosesAt хүрэх) мэдэгдэл явахгүй.

## 10. Үүрэг бүрийн эрх
Эрхийн хуваарилалт: `crossword:manage` нь org-admin-д (`src/lib/default-roles.ts:22`, `scripts/seed.ts:266`), super-admin-д бүх эрх. HR, "Тест өгөгч" role-д байхгүй.

| Үйлдэл | super-admin | org-admin | HR | нэгжийн удирдлага | энгийн ажилтан | тест өгөгч |
|---|---|---|---|---|---|---|
| Сан / импорт / тор удирдах / тайлан (crossword:manage) | Тийм | Тийм | Үгүй | Үгүй | Үгүй | Үгүй |
| Нэгдэх / тоглох / үр дүн (session + audience) | Тийм* | Тийм* | Тийм* | Тийм* | Тийм* | Тийм* (/quiz руу хумигддаг) |
\* зөвхөн өөрийн org-ийн, audience-д багтсан торонд. Нэгжийн scope (`:unit`) эрх байхгүй — тайлан org-wide.

## 11. Хэрэглэгчийн урсгалууд
**А. Асуулт нэмэх:** /crossword/bank → "Шинэ асуулт" → `QuestionFormDialog` (клиент: хоосон эсэх) → `createCrosswordQuestion` → `requirePermission` → Zod + `validateAnswer` → ангилал org шалгах → INSERT → аудит → revalidate → toast, жагсаалт дахин татна.

**Б. Excel импорт:** "Excel импорт" → загвар татах (`/api/crossword/import-template`) → файл сонгох → `previewCrosswordImport` (хэмжээ, magic bytes, parse, давхардал) → тоо/алдаа харуулна → "N асуулт импортлох" → `commitCrosswordImport` (дахин parse, транзакцаар INSERT) → toast.

**В. Тор үүсгэх → нийтлэх:** /crossword/manage/new → `CrosswordForm` → `createCrossword` → эрх → Zod → `autoSelectWords` → `generateCrossword` → audience resolve → транзакц (crossword, targets, participant=үүсгэгч, placements) → аудит → `/crossword/manage/{id}` руу. Detail → "Нийтлэх" → `publishCrossword` → audience-д мэдэгдэл.

**Г. Тоглогч:** /quiz → `getMyCrosswords` (published эсвэл өөрийн attempt-тэй, audience шүүлт) → бүртгэлийн фазад "Нэгдэх" (`joinCrossword`) → тоглолтын фазад "Тоглох" (`startCrosswordAttempt`, click-ээс л) → `/crossword/{id}/play?a={attemptId}` (`getCrosswordPlayGrid`) → бөглөх (autosave) → "Илгээх" → ConfirmDialog → `submitCrosswordAnswers` (дүгнэх, оноо, claim) → `/crossword/attempts/{id}` (үр дүн + тэргүүлэгчид).

**Д. Хаах:** Detail/жагсаалт → "Хаах" → ConfirmDialog → `closeCrossword` → claim → draft-тай оролдлогыг дүгнэж submitted болгох → аудит → дуусгагдсан тоглогчдод мэдэгдэл → toast (N дуусгасан, M алгассан).

**Е. Тайлан:** /crossword/report → `getCrosswordReport` (алдаа бол /forbidden) → огноо шүүх → тор мөр дарж `getCrosswordLeaderboard`.

## 12. Хуудаснууд
| Route | Зорилго / өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|
| /crossword/bank | Асуултын сан (20/хуудас), ангилал | CRUD, идэвх, импорт | crossword:manage (`getMyPermissions` → /forbidden) | Sidebar "Асуултын сан" (sidebar.tsx:147) |
| /crossword/manage | Торын жагсаалт (хэмжээ, байрласан/нийт, төлөв) | Нийтлэх/буцаах/хаах/нээх/устгах | crossword:manage | Sidebar "Үгийн сүлжээ үүсгэх" (sidebar.tsx:148) |
| /crossword/manage/new | Үүсгэх форм + хүрээний сонголт | Үүсгэх | crossword:manage | Жагсаалтын "Шинэ үгийн сүлжээ" |
| /crossword/manage/[id] | Тор урьдчилан харах (үсэг нуух/харуулах), clue, алгассан, хүрээ, оролцогч, бүртгэлийн хугацаа, stale анхааруулга | Бүх төлөвийн үйлдэл + "Тоглолт эхлүүлэх" | crossword:manage | Жагсаалтаас |
| /crossword/[id]/play?a= | Тоглох тор + clue | Бөглөх, илгээх | Эзэмшигч, in_progress (эс бол /quiz) | /quiz-ийн "Тоглох" |
| /crossword/attempts/[id] | Оноо, зөв/буруу тор, үгс, тэргүүлэгчид | — | Эзэмшигч, submitted (эс бол /quiz) | Илгээсний дараа, мэдэгдлээс |
| /crossword/report | KPI, тор тус бүр, ажилтнаар, тэргүүлэгчид | Огноо/гарчгаар шүүх | crossword:manage | Sidebar "Тайлан" (sidebar.tsx:149) |

## 13. Бусад модультай хамаарал
- **Quiz:** `quiz_categories`, `QUIZ_AUDIENCE_TYPE/LABELS` дахин ашиглана (`schema/crossword.ts:3-9`); тоглогчийн UI `/quiz` (`quiz/page.tsx:7,19`, `MyCrosswordList.tsx`, `MyQuizBoard.tsx`), `/quiz/report`-ын "Үгийн сүлжээ" таб (`QuizCrosswordTab.tsx`, `getCrosswordTabAvailability`). quiz:take gate-ээр тест өгөгч /quiz руу хумигдана.
- **Word Search:** crossword-ийн audience/join/start загварыг хуулбарласан (`wordsearch-play.ts:124,246,300`).
- **Users / org structure:** audience resolve (`users`, `user_org_units`, `org_units`, `positions`).
- **Shared:** `AudienceSelector`, `UserAvatar`, `StatusBadge`, `ConfirmDialog`, `DataCardField`, `PageHeader`, `EmptyState`; `notify`, `writeAuditLog`, `format.ts`.
- **Badges:** холбоо илрээгүй (Шалгах боломжгүй — энэ модулийн файлд лавлагаа алга).

## 14. Хэрэгжилтийн байдал
- **Бүрэн:** сан CRUD, Excel импорт + загвар, автомат үүсгэлт/дахин үүсгэлт, audience (dynamic "all" + snapshot), бүртгэл/тоглолтын фаз, race-safe эхлэх/илгээх/хаах, autosave, оноо, үр дүн, тэргүүлэгчид, тайлан, мобайл карт горим, unit тест (generate/import-parse/scoring).
- **Дутуу:**
  - Тоглох хугацааны хязгаар/таймер байхгүй — оролдлого хязгааргүй in_progress байж болно (зөвхөн хаах sweep-ээр, draft байвал) — `crossword-play.ts:557-611`, `crossword.ts:796-807`.
  - Үүсгэсний дараа гарчиг/хэмжээ/хүрээ/бүртгэлийн хугацааг засах action байхгүй (update action алга — `crossword.ts`).
  - Импортод ангилал багана дэмжигдэхгүй — `import-parse.ts:4-5`, `crossword-import.ts:127`.
  - Серверийн `draft_answers`-аас клиент сэргээхгүй (өөр төхөөрөмжөөс үргэлжлүүлэхэд хоосон) — `CrosswordPlayGrid.tsx:50-58`.
- **Ажиллахгүй (хэсэгчлэн):** scoped audience-тэй торыг үүсгэгч өөрөө targets-д ороогүй бол /quiz жагсаалтад харагдахгүй (доорх #1).

## 15. Анзаарсан асуудлууд (аудитын урьдчилсан тэмдэглэл)
1. **Дунд** — Үүсгэгчийг participant болгож байгаа ч жагсаалтаас хасагддаг. `crossword.ts:239-245` үүсгэгчийг "өөрийн торыг тоглох боломжтой байх" зорилгоор нэгдүүлдэг, гэвч `getMyCrosswords` нь audienceType ≠ "all" үед зөвхөн `crossword_targets`-д байгаа торыг үлдээнэ (`crossword-play.ts:161-176`) — attempt-тэй байсан ч хасна. Үр дүн: үүсгэгч тоглох/үр дүнгээ харах орох цэггүй. Давтах: хүрээ = "users" (өөрийгөө сонгохгүй) → нийтлэх → бүртгэл хаах → /quiz.
2. **Дунд** — Генератор шинэ үгээр одоо байгаа collinear үгийг "залгиж" болно. `canPlaceWord` (`generate.ts:108-126`) нь шинэ үгийн өмнөх/дараах нүд болон огтлолцолгүй нүдний перпендикуляр хөршийг шалгадаг ч, ижил чиглэлд одоо байгаа үгийг бүхэлд нь агуулсан байрлалыг хориглодоггүй (ж: "БВ" хэвтээ байхад "АБВГ"-ийг мөн мөрөнд нэг нүдний өмнөөс). `countOverlap` ийм байрлалыг илүү оноотой гэж үзнэ (`generate.ts:260-261`). Үр дүн: нэг мөрөнд давхацсан 2 хэвтээ clue. Тест хамрахгүй (`generate.test.ts`). Давтах: `generateCrossword([{q1:"БВ"},{q2:"АБВГ"}], 10,10, seed)` хэд хэдэн seed-ээр.
3. **Дунд** — Cleanup скрипт бүх байгууллагын crossword өгөгдлийг org шүүлтгүй устгана (`scripts/cleanup-crossword-instances.ts:125-131`). `--confirm`-оор асуулгүй. Олон tenant production DB дээр нэг org-ийн хүсэлтээр ажиллуулбал бусдынх устана.
4. **Дунд** — Хугацааны бонус зөв хувиас хамаардаггүй: 1 зөв үгтэй шууд илгээвэл base бага ч бонус ~200 бүтэн (`scoring.ts:391-393` → `scoring.ts:37-39`; тест `scoring.test.ts:41-46` үүнийг зориуд баталгаажуулна). Ж: 10% зөв + 0с → 100+200=300, харин 25% зөв удаан → 250. Хурдан "таамаглаж илгээх" стратегийг урамшуулна; бонусыг base-ээр жинлэх (bonus × base/1000) санал.
5. **Дунд** — `unpublishCrossword` тоглолт явагдаж байхад ч (attempt байгаа) зөвшөөрнө, мэдэгдэлгүй (`crossword.ts:619-624`); detail хуудсанд confirm-гүй (`CrosswordDetailClient.tsx:65-77,159-167`). Нэгдсэн боловч эхлээгүй хэрэглэгчид жагсаалтаас алга болно (`crossword-play.ts:151-154`); эхэлсэн нь үргэлжилнэ — зөрчилтэй UX.
6. **Бага** — Fire-and-forget мэдэгдлийн IIFE-д catch байхгүй: `getCrosswordAudienceUserIds` эсвэл participants select унавал unhandled rejection (`crossword.ts:582-597,699-717,866-880`).
7. **Бага** — `publishCrossword`/`unpublishCrossword`/`startCrosswordPlay`/`reopenCrossword` нөхцөлт UPDATE-ийн нөлөөлсөн мөрийн тоог шалгахгүй тул race-д алдсан ч аудит + мэдэгдэл явуулж "амжилттай" буцаана (`crossword.ts:565-597,623-639,683-717,907-924`).
8. **Бага** — `regenerateCrossword`, `deleteCrossword`-ийн "attempt байхгүй" шалгалт транзакцаас гадна (`crossword.ts:315,945`); draft төлөвт шинэ attempt үүсэхгүй тул бодит эрсдэл бага ч, unpublish хийгдсэн торын resume замаар (`crossword-play.ts:298` — attempt-тэй хэрэглэгч gate алгасна) attempt шинээр үүсэхгүй тул хамгаалагдсан. Тэмдэглэл төдий.
9. **Бага** — Тайлангийн огнооны шүүлт `submitted_at::date` нь DB session-ийн timezone-оор (`crossword-report.ts:97-98`); DB UTC бол UTC+8 өдрийн хил зөрнө. DB контейнерийн TZ: Шалгах боломжгүй (docker-compose.yml:33-ын TZ аль service-д хамаарахыг энд нягтлаагүй).
10. **Бага** — `datetime-local` утгыг серверт `new Date(v)`-ээр (`crossword.ts:224-225`) серверийн локал цагаар тайлбарлана; production Dockerfile TZ=Asia/Ulaanbaatar (`Dockerfile:42`) тул зөв, гэхдээ өөр TZ-тэй орчинд 8 цагаар шилжинэ. Клиентээс ISO (offset-тэй) илгээх нь найдвартай.
11. **Бага** — Detail дээр фазын badge буруу: `phase !== "draft"` бол "Бүртгэл явагдаж байна" гэж харуулна — "closed" болон "registration_not_started" фазад ч (`CrosswordDetailClient.tsx:228-232`).
12. **Бага** — Тэргүүлэгчдийн rank `i + 1` — тэнцсэн оноо+хугацаатай хүмүүс өөр байр авна (`crossword-play.ts:801`, `CrosswordReportTables.tsx:305,340`). auto_finished оролдлогын хугацаа (хаах цаг − эхэлсэн) leaderboard-д орж эрэмбэд нөлөөлнө (`leaderboard.ts:556` ≈ `leaderboard.ts:61`), тайлангийн дунджаас хассантай зөрнө (`crossword-report.ts:57`).
13. **Бага** — Audience гишүүнчлэл зөвхөн join үед шалгагдана; дараа нь идэвхгүй болсон/хүрээнээс хасагдсан хэрэглэгч тоглож чадна (`crossword-play.ts:306-320`) — зориуд (write-once), гэхдээ идэвхгүй хэрэглэгч session-тэй үлдвэл.
14. **Бага** — `getCrosswordQuestions` нь `page/pageSize`-ийг клиентээс валидацигүй авна (`crossword-questions.ts:72-73`) — сөрөг/хэт том утга (зөвхөн manage эрхтэй). Хайлт зөвхөн асуултын текстээр, хариултаар биш (`:77`).
15. **Бага** — Импорт мөр бүрийг тусад нь INSERT (≤500 round-trip, транзакц дотор) — `crossword-import.ts:124-134`; batch insert хангалттай.
16. **Бага (стиль)** — Шууд palette өнгө: `text-green-600`, `text-amber-600`, `bg-green-50`, `text-red-500`, `text-slate-400` г.м. (`CrosswordPlayGrid.tsx:280-281,386,412`; `CrosswordResultClient.tsx:24-25,111-112,121-122,179-185,195,229`; `CrosswordReportTables.tsx:145-148,160-161`; `CrosswordReportClient.tsx:47-50`; `ImportQuestionsDialog.tsx:145,156,162`; `CrosswordBankClient.tsx:127`). `--success`/`--warning` токен байгаа (`globals.css:28,82`) тул тэдгээрээр солих боломжтой. Dialog overlay `bg-black/50` (`ImportQuestionsDialog.tsx:76`, `QuestionFormDialog.tsx:86`). Excel загварт `argb: "FFE5E7EB"` (`import-template/route.ts:26`, файл тул хамаагүй). Inline style зөвхөн grid layout-д.
17. **Бага (a11y)** — Тайлангийн мөр `<tr onClick>` гараар (keyboard) нээгдэхгүй (`CrosswordReportTables.tsx:258-261`); тоглох торын input-д aria-label байхгүй (`CrosswordPlayGrid.tsx:345-358`).
18. **Бага (UI текст)** — Монгол бус текст: toast/алдааны "Autosave өгөгдөл буруу.", "Autosave алдаа." (`crossword-play.ts:633,658`, хэрэглэгчид харагддаггүй — console). Бусад UI текст монгол.

## 16. Уншсан файлууд
- [x] scripts/cleanup-crossword-instances.ts
- [x] src/app/(app)/(guarded)/crossword/[id]/play/_components/CrosswordPlayGrid.tsx
- [x] src/app/(app)/(guarded)/crossword/[id]/play/page.tsx
- [x] src/app/(app)/(guarded)/crossword/attempts/[id]/_components/CrosswordResultClient.tsx
- [x] src/app/(app)/(guarded)/crossword/attempts/[id]/page.tsx
- [x] src/app/(app)/(guarded)/crossword/bank/_components/CrosswordBankClient.tsx
- [x] src/app/(app)/(guarded)/crossword/bank/_components/DeleteQuestionButton.tsx
- [x] src/app/(app)/(guarded)/crossword/bank/_components/ImportQuestionsDialog.tsx
- [x] src/app/(app)/(guarded)/crossword/bank/_components/QuestionFormDialog.tsx
- [x] src/app/(app)/(guarded)/crossword/bank/page.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/[id]/_components/CrosswordDetailClient.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/[id]/_components/CrosswordPreview.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/[id]/page.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/_components/CrosswordManageClient.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/new/_components/CrosswordForm.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/new/page.tsx
- [x] src/app/(app)/(guarded)/crossword/manage/page.tsx
- [x] src/app/(app)/(guarded)/crossword/report/_components/CrosswordReportClient.tsx
- [x] src/app/(app)/(guarded)/crossword/report/_components/CrosswordReportTables.tsx
- [x] src/app/(app)/(guarded)/crossword/report/page.tsx
- [x] src/app/api/crossword/import-template/route.ts
- [x] src/db/schema/crossword.ts
- [x] src/lib/crossword/audience.ts
- [x] src/lib/crossword/generate.test.ts
- [x] src/lib/crossword/generate.ts
- [x] src/lib/crossword/grading.ts
- [x] src/lib/crossword/import-parse.test.ts
- [x] src/lib/crossword/import-parse.ts
- [x] src/lib/crossword/leaderboard.ts
- [x] src/lib/crossword/normalize.ts
- [x] src/lib/crossword/phase.ts
- [x] src/lib/crossword/scoring.test.ts
- [x] src/lib/crossword/scoring.ts
- [x] src/lib/crossword/status.ts
- [x] src/lib/validators/crossword.ts
- [x] src/server/actions/crossword-import.ts
- [x] src/server/actions/crossword-play.ts
- [x] src/server/actions/crossword-questions.ts
- [x] src/server/actions/crossword-report.ts
- [x] src/server/actions/crossword.ts

Холбогдох гадаад файл (жагсаалтад ороогүй, лавлагаанд уншсан): `src/lib/default-roles.ts`, `scripts/seed.ts` (эрхийн хуваарилалт), `src/components/layout/sidebar.tsx:147-149`, `src/app/globals.css` (токен), `Dockerfile`, `docker-compose.yml` (TZ), `src/app/(app)/(guarded)/quiz/page.tsx` (grep).
