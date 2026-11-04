# Модуль: wordsearch (Үг олдог)

> ТӨЛӨВ: БҮРЭН. Жагсаалтын 47 файл бүгд `[x]` (бүтнээр уншсан). Кодод, өгөгдөлд хүрээгүй. Мөрийн дугаар = уншсан агшны байдал.

## 1. Зорилго
Байгууллагын ажилтнуудад зориулсан үг олдог (word search) тэмцээн. Админ үгийн сан (хэл mn/en, чөлөөт ангилал) бүрдүүлж (гараар / Excel импорт), хэл+ангилал+хэмжээ (5–30) өгөхөд сангаас санамсаргүй үг сонгон 8 чиглэлтэй торонд автоматаар байрлуулна. Ажилтан бүртгэлийн фазад "Нэгдэж", тоглолтын фазад торыг чирж үг олно; оноо = олдсон үгийн % (суурь 1000) + хугацааны бонус (≤200). Live SSE-ээр тэргүүлэгчид, "+1" хөөс, үг тус бүрийн "хэдэн хүн таасан" badge шинэчлэгдэнэ. Админ тайлан, жагсаалтыг үздэг. Тоглогчийн орох цэг `/quiz` (`MyWordSearchList`, quiz модулийн файл).

## 2. Үйлдлүүд
**Админ (`wordsearch:manage`)**
- Үгийн сан: жагсаах/шүүх (ангилал, хэл, идэвхтэй, хайлт, 20/хуудас), нэмэх, засах, идэвхгүй болгох/сэргээх, устгах (puzzle-д ашиглагдаагүй бол), Excel импорт (загвар → preview → commit).
- Puzzle: үүсгэх (гарчиг, хэл, ангилал(ууд), хэмжээ, үгийн тоо, бүртгэлийн цонх, audience, "би оролцоно"), дахин үүсгэх (ноорог, оролдлогогүй), нийтлэх, ноорог руу буцаах, "Тоглолт эхлүүлэх", хаах, дахин нээх, устгах (ноорог), оролцогч хасах (бүртгэлийн фазад), хариултыг нүдээр харах/нуух.
- Тайлан: KPI карт, puzzle бүрээр, ажилтнаар, puzzle-ийн тэргүүлэгчид; огнооны шүүлт.

**Ажилтан (зөвхөн session)**
- `/quiz` дээр өөрт оногдсон puzzle харах, нэгдэх, тоглож эхлэх/үргэлжлүүлэх, үг олох (drag), дуусгах, үр дүн + live тэргүүлэгчид харах.

## 3. Бизнесийн дүрмүүд
**Үгийн сан / normalize**
- mn: зөвхөн кирилл+зай+зураас; en: латин+зай+зураас; normalize = том үсэг, үсэг биш бүгдийг хасна; доод урт 2 — `src/lib/wordsearch/normalize.ts:8-10,24-29,31-52`.
- Үг ≤255, ангилал ≤100 (trim + дотоод зай нэгтгэнэ, том/жижиг хадгална) — `validators/wordsearch.ts:6-15`, `normalize.ts:20-22`.
- UNIQUE(org, category, language, word_normalized) — `schema/wordsearch.ts:67`; CRUD 23505-ыг барьж монгол мессеж — `wordsearch-words.ts:150-152,205-207`. Ангилал нь `quiz_categories` биш, чөлөөт текст — `schema:37-43`.
- Устгал: `wordsearch_placements.word_id` RESTRICT → 23503 барьж "идэвхгүй болгоно уу" — `wordsearch-words.ts:277-288`, `schema:140-141`.
- Хайлт: ilike + normalized хайлт (зай/зураас үл хамаарна), LIKE escape — `wordsearch-words.ts:13-15,76-86`.

**Excel импорт**
- ≤10MB, magic bytes (ZIP/OLE2) — MIME-д итгэхгүй — `wordsearch-import.ts:19-31,42`.
- Толгой: Ангилал/category, Хэл/language, Үг/word; бусад багана үл тоомсорлоно — `import-parse.ts:65-82`. Хэл: mn/Монгол, en/Англи — `:58-63`.
- ≤500 мөр (хэтэрвэл бүх файл татгалзана), алдаа ≤200 — `import-parse.ts:9,13,144-147`; `wordsearch-import.ts:88,122,97`.
- Давхардал: санд/файлд байгаа нь зөвхөн анхааруулга; `dupKey` ангиллыг case-insensitive (`toLocaleLowerCase("mn")`) харьцуулна — `import-parse.ts:42-45,154-161`.
- Commit үед файлыг серверт дахин уншиж валидацилна; НЭГ batch INSERT + `onConflictDoNothing` (нэг statement тул атомик) — `wordsearch-import.ts:118-148`. skipped = алдаа + (valid − inserted) — `:151`.
- Загварт formula injection-ийн `guardCell` — `api/wordsearch/import-template/route.ts:5-9`.

**Puzzle үүсгэх**
- Хэмжээ 5–30, үгийн тоо 3–100, `z.coerce.number().int()` — `validators:33-39`. Ангилал хоосон = бүх ангилал — `:36-38`, `wordsearch.ts:170-177`.
- Идэвхтэй үгийг хэл (+ангилал)-аар org-оор шүүж, wordNormalized-аар dedup (ангилал хоорондын ижил үг), `available < wordCount` бол алдаа — `wordsearch.ts:172-202`. `shuffle` = `Math.random` Fisher-Yates, `slice(0, wordCount)` — `:97-104,204`.
- Seed: `Date.now() ^ random` — `:207`.
- Генератор: давхардсан үгийг алгасна; урт > max(rows,cols) алгасна; shuffle → уртаар буурах эрэмбэ (тэнцвэл shuffle дараалал); үг бүрд ≤80 оролдлого (санамсаргүй чиглэл+эхлэл, `canPlaceWord`: нүд хоосон эсвэл ижил үсэг); амжилтгүй бол "Байршуулах зай олдсонгүй."; үлдсэн нүдийг хэлний цагаан толгойн санамсаргүй үсгээр дүүргэнэ — `src/lib/wordsearch/generate.ts:143-221,54,112-129`. mulberry32 seeded PRNG — `:74-82`.
- Зөвлөмж: нягтрал ≤75% (`RECOMMENDED_MAX_DENSITY`), `estimateMaxWordCount` UI hint — `generate.ts:66-71`, `PuzzleForm.tsx:85-88`. Эмпирик тест `generate.test.ts:208-250`.
- audienceType≠all бол targetIds заавал; сонгосон хүрээнд идэвхтэй ажилтан ≥1 — `validators:49-51`, `wordsearch.ts:211-218`. "all" үед `wordsearch_targets` мөр хадгалахгүй, динамик — `wordsearch.ts:55`, `lib/wordsearch/audience.ts:20-25`.
- Puzzle + targets + (үүсгэгч аудиторид багтвал) participant + placements (placed ба skipped, skipReason-тай) НЭГ транзакцид — `wordsearch.ts:220-284`.
- Бүртгэлийн цонх nullable; closes > opens — `validators:42-43,52-57`. `new Date(str)` серверт хөрвүүлнэ — `wordsearch.ts:226-227` (асуудал P-1).

**Фаз**
- `computeWordSearchPhase`: closed→closed; draft→draft; now<opensAt→registration_not_started; now>=closesAt→playing; бусад→registration — `phase.ts:11-22`. Серверийн шийдвэр бүрд шинэ `now`-оор дахин тооцно.
- Нийтлэхэд ≥1 байрласан үг — `wordsearch.ts:598-604`. Дахин үүсгэх/устгах: зөвхөн draft ба оролдлогогүй — `:326-331,706-711`. Ноорог руу буцаах: published ба оролдлогогүй — `:662-669`.
- "Тоглолт эхлүүлэх": published + фаз = registration (allow-list), `registration_closes_at = now` — `:753-768`.
- Дахин үүсгэх: үгийн жагсаалтыг placements-аас (wordId) авч, текстийг сангаас дахин уншина (устсан бол снапшот) — `:333-356`. Шинэ seed; хуучин placements устгаад шинээр insert (транзакц) — `:361-402`.
- `isStale` = сангийн word_normalized ≠ placements.word — `:569`.

**Тоглох**
- Нэгдэх: published, фаз registration, audience гишүүн; UNIQUE + `onConflictDoNothing`; зөвхөн шинээр орсон үед SSE emit — `wordsearch-play.ts:266-289,276-279`.
- Эхлэх: оролдлого байвал бүх gate алгасна (resume/already); байхгүй бол published + фаз playing + participant — `:327-357`. Транзакц: `pg_advisory_xact_lock(hashtext(puzzleId:userId))`, дараа нь puzzle мөрийг `FOR UPDATE`-ээр дахин уншиж (raw execute → timestamptz STRING тул `new Date()` хөрвүүлнэ) фаз шалгана; `txNow` авсны дараа `startedAt` — `:364-434`. UNIQUE(puzzle,user) — `schema:242`. `total_words_count` = placed тоо (снапшот) — `:419-431`.
- Тоглох тор: `gridLetters` бүтнээр + үгийн ТЕКСТ жагсаалт; координат илгээхгүй (олдсон үгэнд л) — `:451-515`.
- Сонголтын шалгалт: `findWordInputSchema` (0..29 int) — `:31-37`; шулуун шугам (мөр/багана/яг диагональ) шалгаад зам дагуух ҮСГИЙГ `gridLetters`-ээс уншиж, ЭХЛЭЭД forward pass бүх үгээр, дараа нь reversed pass — `grading.ts:41-82` (2-pass: "КОТ"/"ТОК" антоним хосын баг зассан, `grading.test.ts:32-38`). Чиглэл/байрлал placement-тэй таарах албагүй (санамсаргүй давхцал ч зөв) — `grading.ts:4-13`.
- Олсон үгийн бичилт: attempt мөрийг `FOR UPDATE` → `in_progress` дахин шалгана → `found_words` INSERT `onConflictDoNothing` → зөвхөн шинээр орсон үед `found_words_count+1`; нэг транзакц — `wordsearch-play.ts:588-606`. Идемпотент.
- Оноо: `base = round(found/total × 1000)`; `par = total × 30 сек`; `bonus = base>0 && elapsed ≤ par ? round(200 × (1 − elapsed/par)) : 0`; `total ≤ 0` → 0 (0-д хуваахаас хамгаална) — `scoring.ts:6-44`. Дээд = 1200.
- Хугацаа серверийн `startedAt`-аас: `submit` — `(Date.now() − startedAt)/1000` бутархай — `wordsearch-play.ts:690`; `close` — `(now − startedAt)/1000` бутархай — `wordsearch.ts:886`; live — `Math.round` — `live-leaderboard.ts:54`.
- Дуусгах: attempt `FOR UPDATE` → `in_progress` бол оноо тооцоод `submitted`; өөр бол хадгалсан оноог буцаана (идемпотент) — `wordsearch-play.ts:675-700`. Бүх үг олдвол клиент автоматаар илгээнэ — `WordSearchPlayGrid.tsx:128-135`.

**Хаах (sweep)**
- published→closed claim (WHERE status='published'); амжилтгүй бол шалтгааныг ялгаж `WordSearchCloseConflictError` — `wordsearch.ts:846-862`. Claim-ийн дараа `now` — `:867`.
- ИДЭВХТЭЙ БҮХ attempt (0 олсон ч) `UPDATE ... FROM (VALUES)` нэг query-ээр `submitted`, `auto_finished=true`, оноо = олсноор; `WHERE status='in_progress'` тул зэрэгцээ submit-тэй давхар бичихгүй — `:869-910`. Хоосон хариулт шалгахгүй (crossword-оос ялгаатай).
- Дахин нээх: closed→published — `:962-977`.

**Тэргүүлэгчид / тайлан**
- Эрэмбэ: оноо ↓, олсон үг ↓, хугацаа ↑ — live: `live-leaderboard.ts:72-76`; эцсийн: `leaderboard.ts:55`. In_progress мөрийн оноо = `computeWordSearchScore` (provisional) — `live-leaderboard.ts:55-61`.
- Үг тус бүрийн "хэдэн оролцогч таасан": `COUNT(DISTINCT attempt_id)` ÷ `wordsearch_participants` тоо — `word-progress.ts:18-43`.
- Тайлан: `avgScorePct = ROUND(AVG(found/NULLIF(total,0)×100),1)` (оноо биш олдсон %), дундаж хугацаанаас `auto_finished` хасна, `sufficient = attempts ≥ 2` — `wordsearch-report.ts:52,56,170`. Огноо шүүлт `submitted_at::date` — `:96-97`.

## 4. Төлөвийн шилжилт
Puzzle (`wordsearch_puzzles.status`):
| Аас → Руу | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (шинэ) → draft | wordsearch:manage | — | wordsearch.ts:224 |
| draft → published | wordsearch:manage | ≥1 байрласан үг; conditional UPDATE | wordsearch.ts:598-607 |
| published → draft | wordsearch:manage | оролдлогогүй | wordsearch.ts:667-672 |
| published → closed | wordsearch:manage | sweep + транзакц, claim | wordsearch.ts:846-910 |
| closed → published | wordsearch:manage | — | wordsearch.ts:976-977 |
| draft → (устах) | wordsearch:manage | оролдлогогүй | wordsearch.ts:706-713 |

Фаз (тооцоолсон, хадгалагдахгүй): draft / registration_not_started / registration / playing / closed — `phase.ts:11-22`. registration→playing: цаг `closesAt` хүрэх эсвэл гараар (`wordsearch.ts:768`).
Attempt: in_progress → submitted (тоглогч дуусгах `wordsearch-play.ts:695-697`; админ хаах `wordsearch.ts:901-907`; хоёулаа `status='in_progress'` claim-тай). Буцах шилжилт байхгүй.

## 5. Файлууд
- **Pages/routes** (`src/app/(app)/(guarded)/wordsearch/`): `[id]/play/page.tsx`, `attempts/[id]/page.tsx`, `bank/page.tsx`, `manage/page.tsx`, `manage/new/page.tsx`, `manage/[id]/page.tsx`, `report/page.tsx`.
- **API**: `src/app/api/wordsearch/[id]/stream/route.ts` (SSE), `src/app/api/wordsearch/import-template/route.ts`.
- **Components**: `[id]/play/_components/{WordSearchPlayGrid,WordSearchLeaderboardPanel}.tsx`, `_components/WordFoundToast.tsx`, `attempts/[id]/_components/WordSearchResultClient.tsx`, `bank/_components/{WordSearchBankClient,WordFormDialog,ImportWordsDialog,DeleteWordButton}.tsx`, `manage/_components/WordSearchManageClient.tsx`, `manage/[id]/_components/{PuzzleDetailClient,WordSearchPreview}.tsx`, `manage/new/_components/PuzzleForm.tsx`, `report/_components/{WordSearchReportClient,WordSearchReportTables}.tsx`.
- **Actions**: `src/server/actions/{wordsearch,wordsearch-play,wordsearch-words,wordsearch-import,wordsearch-report}.ts`.
- **Validators**: `src/lib/validators/wordsearch.ts`.
- **Schema**: `src/db/schema/wordsearch.ts`.
- **Lib** (`src/lib/wordsearch/`): `audience, colors, emitter, generate(+test), grading(+test), import-parse, leaderboard, live-leaderboard, normalize, phase, scoring, status, util, word-progress`.
- **Scripts**: `scripts/cleanup-wordsearch-instances.ts`.
- **Холбогдох гадаад файл** (уншсан/grep): `scripts/seed.ts:140,267` (permission + org-admin), `src/lib/default-roles.ts:23`, `src/components/layout/sidebar.tsx:155-157`, quiz модулийн `MyWordSearchList.tsx`, `QuizWordSearchTab.tsx` (зөвхөн нэр grep, бүтнээр уншаагүй), `@/db/schema/quiz` (`QUIZ_AUDIENCE_TYPE`).

## 6. Өгөгдлийн хүснэгтүүд (`src/db/schema/wordsearch.ts`)
| Хүснэгт | Гол багана | FK / UNIQUE / cascade | org_id |
|---|---|---|---|
| wordsearch_words | category(100, чөлөөт), language(2), word, word_normalized, is_active, created_by | org CASCADE; created_by RESTRICT; UNIQUE(org,category,language,word_normalized) `:67` | тийм |
| wordsearch_puzzles | title, grid_rows/cols, language, status, audience_type, grid_letters jsonb, registration_opens_at/closes_at (nullable), created_by | org CASCADE; индекс (org), (org,status) | тийм |
| wordsearch_placements | puzzle_id, word_id, placed, start_row/col, dr, dc, word(снапшот), skip_reason | puzzle CASCADE; **word_id RESTRICT**; UNIQUE(puzzle,word) `:152` | тийм |
| wordsearch_targets | puzzle_id, user_id | puzzle CASCADE, user CASCADE; UNIQUE(puzzle,user) | тийм |
| wordsearch_participants | puzzle_id, user_id, joined_at | puzzle/user CASCADE; UNIQUE(puzzle,user) | тийм |
| wordsearch_attempts | puzzle_id, user_id, started_at, submitted_at, score int, found_words_count, total_words_count, status, auto_finished | puzzle/user CASCADE; UNIQUE(puzzle,user) `:242` | тийм |
| wordsearch_found_words | attempt_id, placement_id, found_at | attempt CASCADE; **placement_id RESTRICT**; UNIQUE(attempt,placement) | тийм |
- status/audience_type/language-д CHECK constraint байхгүй (`normalize*` функцээр хамгаална) — `schema:11,30,87`.
- RLS байхгүй (CLAUDE.md-д дурдсанаар); хамгаалалт зөвхөн app-level org шүүлтүүр.

## 7. Server action / API route
Бүх action `"use server"`; `requirePermission`/`requireSession` + `getSessionOrgId()` (client-ийн orgId-д итгэхгүй).
| Action | Эрх | Org шүүлт | Тайлбар |
|---|---|---|---|
| createPuzzle `wordsearch.ts:157` | manage | тийм | Zod, `db.transaction`, audit, revalidate /wordsearch/manage |
| regeneratePuzzle `:309` | manage | тийм | draft+оролдлогогүй; транзакц (delete+insert+update) |
| getPuzzles `:426`, getPuzzleDetail `:474`, getWordSearchTargetOptions `:1084` | manage | тийм | uuid шалгана |
| publishPuzzle `:581` | manage | тийм | conditional UPDATE (транзакцгүй); notify IIFE |
| unpublishPuzzle `:650`, deletePuzzle `:694`, reopenWordSearch `:962` | manage | тийм | conditional UPDATE / DELETE |
| startWordSearchPlay `:738` | manage | тийм | emit `play_started`; notify |
| closeWordSearch `:827` | manage | тийм | `db.transaction`; emit leaderboard |
| removeParticipant `:1009` | manage | тийм | атомик `DELETE…WHERE EXISTS(registration фаз)` — TOCTOU-гүй |
| getMyWordSearches `play:129`, joinWordSearch `:250` | session | тийм | audience scoping |
| startWordSearchAttempt `:305` | session | тийм | advisory lock + FOR UPDATE tx |
| getWordSearchPlayGrid `:451`, findWord `:523`, submitWordSearchAttempt `:650`, getWordSearchAttemptResult `:723`, getWordSearchAttemptLeaderboard `:798` | session (эзэмшигч шалгана) | тийм | findWord/submit — FOR UPDATE tx |
| getWordSearchCategories/Words, createWord, updateWord, toggleWordActive, deleteWord (`words.ts`) | manage | тийм | update/toggle/delete-д uuid шалгалтгүй |
| previewWordSearchImport, commitWordSearchImport | manage | тийм | |
| getWordSearchReport, getWordSearchLeaderboard, getWordSearchTabAvailability (`report.ts`) | manage | тийм | |
| `GET /api/wordsearch/[id]/stream` | session; admin эсвэл participant | puzzle-г хэрэглэгчийн org-оор | SSE |
| `GET /api/wordsearch/import-template` | manage (`.catch(()=>null)`→403) | — | ExcelJS |

## 8. Background / SSE
- Cron/queue байхгүй. Lazy check байхгүй (бүртгэл→тоглолт шилжилт цагаар, тооцоолол хүсэлт бүрд).
- **Emitter** (`lib/wordsearch/emitter.ts`): in-memory `global` Map<puzzleId, Set<controller>> — нэг instance-д л ажиллана (`:1`). `emitToPuzzle` бүх холболтод; `scheduleBroadcast` puzzle бүрд trailing debounce 1500мс (`:47-55`).
- **SSE route** (`stream/route.ts`): session → хэрэглэгчийн org → puzzle org-д байх → admin (`*`/manage) эсвэл `wordsearch_participants` гишүүн, үгүй бол 403 (`:21-58`). Эхний `leaderboard`+`word_progress` snapshot, дараа `: ping` 15с, `cancel`/enqueue алдаанд unsubscribe (`:60-102`).
- **Эвентүүд**: `leaderboard` (findWord debounce; submit; close), `word_progress`, `word_found {userId,name,originClientId}`, `participant_joined`, `participant_removed`, `play_started`. `closed` эвент БАЙХГҮЙ.
- Клиент: PlayGrid (leaderboard, word_progress, word_found), ResultClient (ижил), PuzzleDetailClient (joined/removed). `play_started`-ийг `MyWordSearchList` (quiz) сонсоно гэж коммент заасан — шалгаагүй.

## 9. Мэдэгдэл (`notify`)
| Хэзээ | Хэнд | Байршил |
|---|---|---|
| Нийтлэх | audience (all → org-ийн идэвхтэй бүх хэрэглэгч; бусад → targets) | `wordsearch.ts:623-638` (`.catch` БАЙХГҮЙ) |
| Тоглолт эхлүүлэх | зөвхөн нэгдсэн оролцогчид | `:789-807` (`.catch` бий) |
| Хаах | автоматаар дуусгагдсан хэрэглэгч бүр, link=үр дүн | `:924-939` |
| Бусад (нэгдэх, олох, дуусгах) | мэдэгдэл байхгүй, зөвхөн SSE | — |
Бүгд `void` fire-and-forget; `actorId` өгдөг. Audit log: бүх админ үйлдэлд `void writeAuditLog`.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR / нэгжийн удирдлага | Энгийн ажилтан | Тест өгөгч |
|---|---|---|---|---|---|
| Үгийн сан / импорт | тийм (`*`) | тийм | үгүй (эрх олгохгүй бол) | үгүй | үгүй |
| Puzzle үүсгэх/удирдах/хаах | тийм | тийм | үгүй | үгүй | үгүй |
| Тайлан | тийм | тийм | үгүй | үгүй | үгүй |
| Нэгдэх/тоглох/үр дүн | тийм | тийм | тийм | тийм (audience-д орсон бол) | `/quiz`-д хумигдсан тул тийм (quiz:take gate — санах ойн тэмдэглэл, шалгаагүй) |
| SSE харах | тийм | тийм | participant бол | participant бол | participant бол |
Эрх: `wordsearch:manage` (`seed.ts:140`, org-admin `default-roles.ts:23`). Sidebar: 3 цэг `permission: wordsearch:manage` (`sidebar.tsx:155-157`). Хуудсуудад `requirePermission`/`getMyPermissions` + `/forbidden` (report-оос бусад).

## 11. Хэрэглэгчийн урсгалууд
1. **Үгийн сан**: `/wordsearch/bank` → "Шинэ үг" → `WordFormDialog` (useState, RHF биш) → client шалгалт (хоосон) → `createWord` → Zod+`validateWord` → insert (23505→"аль хэдийн бүртгэлтэй") → audit → revalidate → toast, `router.refresh()`.
2. **Импорт**: "Excel импорт" → загвар татах → файл сонгоход автоматаар `previewWordSearchImport` (бүтэн parse) → тоо/алдаа/давхардал → "Импортлох" → `commitWordSearchImport` (дахин parse + нэг INSERT) → toast.
3. **Puzzle үүсгэх**: `/wordsearch/manage/new` → `PuzzleForm` (хэмжээ blur дээр clamp) → `createPuzzle` → үгийн сонголт+generate+транзакц → `/wordsearch/manage/[id]`.
4. **Нийтлэх → бүртгэл → тоглолт**: detail дээр "Нийтлэх" → notify → ажилтан `/quiz`-д "Нэгдэх" → `joinWordSearch` → админ detail дээр SSE-ээр оролцогч харагдана → "Тоглолт эхлүүлэх" (эсвэл `closesAt` хүрнэ) → "Тоглох" → `startWordSearchAttempt` → `/wordsearch/[id]/play?a=<attemptId>`.
5. **Тоглох**: нүдэн дээр pointer down → drag (8 чиглэлд clamp) → pointer up → `findWord` → олдвол өнгөөр будна, бусад тоглогчид "+1" хөөс; олдохгүй бол 400мс улаан → бүгд олдвол автоматаар/ "Дуусгах"+confirm → `submitWordSearchAttempt` → `/wordsearch/attempts/[id]` (оноо, тор, үгс, live тэргүүлэгчид).
6. **Хаах**: админ "Хаах" confirm → `closeWordSearch` → идэвхтэй оролдлогууд auto-finish → мэдэгдэл → leaderboard broadcast.

## 12. Хуудаснууд
| Route | Зорилго | Үүрэг | Орох зам |
|---|---|---|---|
| `/wordsearch/bank` | Үгийн сан CRUD+импорт | manage (`/forbidden` redirect) | Sidebar "Үгийн сан" |
| `/wordsearch/manage` | Puzzle жагсаалт, нийтлэх/хаах/устгах | manage | Sidebar |
| `/wordsearch/manage/new` | Puzzle үүсгэх | manage | "Шинэ үг олдог" |
| `/wordsearch/manage/[id]` | Дэлгэрэнгүй, оролцогч, фаз, хариулт, дахин үүсгэх | manage (!ok → /wordsearch/manage) | жагсаалт |
| `/wordsearch/report` | Тайлан | manage (`/forbidden`) | Sidebar "Тайлан"; `/quiz/report` таб |
| `/wordsearch/[id]/play?a=` | Тоглох | эзэмшигч; !ok → үр дүн рүү | `/quiz` |
| `/wordsearch/attempts/[id]` | Үр дүн+live тэргүүлэгчид | эзэмшигч; !ok → `/quiz` | play-аас; мэдэгдэл link |

## 13. Бусад модультай хамаарал
- **quiz**: `QUIZ_AUDIENCE_TYPE/LABELS` дахин ашиглана; тоглогчийн орох цэг `/quiz` (`MyWordSearchList`, `MyQuizBoard`), тайлан `quiz/report` таб (`QuizWordSearchTab`); `AudienceSelector` shared component.
- **crossword**: ижил архитектур (phase, audience, advisory lock, close sweep) — хуулбар; цаашдын засварыг хоёр модульд давхар хийх эрсдэл.
- Shared: `notify`, `writeAuditLog`, `ActionResult/zodFieldErrors`, `PageHeader`, `ConfirmDialog`, `StatusBadge`, `DataCardField`, `UserAvatar`, `formatDate/formatDateTime/formatNumber`.
- RBAC: `requirePermission`, `getSessionOrgId`, `getMyPermissions`.

## 14. Хэрэгжилтийн байдал
**Бүрэн**: сан CRUD, импорт, генератор, нийтлэлт/фаз, нэгдэх, тоглолт (race-safe), оноо, SSE leaderboard, хаах sweep, тайлан, мобайл карт горим. Unit тест: `generate.test.ts`, `grading.test.ts` (оноо `scoring.ts`, phase, import-parse, live/final tie-break-д тест ХАРАГДААГҮЙ).
**Дутуу**: puzzle-ийг үүсгэсний дараа засах (title, бүртгэлийн цонх, audience) action БАЙХГҮЙ — зөвхөн "Тоглолт эхлүүлэх"; тоглогчийн дэлгэц дээр цаг (timer) харагдахгүй; "closed" SSE эвент байхгүй; `report`-д огнооны шүүлтийн validation байхгүй.
**Орхисон/анхааруулга**: `scripts/cleanup-wordsearch-instances.ts` одоо ашиглагдаж байгаа эсэх мэдэгдэхгүй (гар скрипт).

## 15. Анзаарсан асуудлууд
| # | Ач | Байршил | Асуудал / давтах зам |
|---|---|---|---|
| P-1 | **Ноцтой** (серверийн TZ UTC бол) | `wordsearch.ts:226-227`, `PuzzleForm.tsx:209,218`, `validators:42-43` | `datetime-local` ("2026-11-05T10:00", бүс-гүй) серверт `new Date(str)` болж серверийн TZ-д тайлагдана. Docker UTC бол UTC+8 хэрэглэгчийн сонгосон бүртгэлийн цонх 8 цагаар хазайна (бүртгэл эрт/хожуу хаагдана). Серверийн TZ — Шалгах боломжгүй. Засвар: клиент ISO(Z) илгээх. |
| P-2 | Дунд | `wordsearch.ts:623-638` | `publishPuzzle` notify IIFE-д `.catch` байхгүй → notify/DB алдаа unhandled rejection. (`startWordSearchPlay:807` буюу `.catch` бий.) |
| P-3 | Дунд | `wordsearch-play.ts:690`, `wordsearch.ts:886`, `live-leaderboard.ts:54` | Эцсийн оноо бутархай elapsed-ээр, live provisional `Math.round(elapsed)`-ээр бодогдоно → bonus ±1 зөрж, in_progress мөрийн оноо дуусгасны дараах оноотой тэнцэхгүй байж болно; tie-break-д round хийсэн хугацаа орж оноо тэнцсэн хосыг эрэмбэлэхэд нөлөөлнө. |
| P-4 | Дунд | `wordsearch-report.ts:96-97` | `submitted_at::date` DB session TZ (UTC)-д; UTC+8-д 00:00–08:00 илгээсэн нь өмнөх өдөрт орно. Мөн `sd/ed` формат шалгалтгүй → буруу утгад 22007 → ерөнхий алдаа. |
| P-5 | Дунд | `wordsearch-report.ts:482`-ийн оронд `:90,:176`, `report/page.tsx:11-12` | `getWordSearchReport` AuthError-ийг дахин шидэх (`:175`) тул `!result.ok → /forbidden` бүтэхгүй, error boundary гарна (CLAUDE.md `guard()` зарчимтай зөрнө). |
| P-6 | Дунд | `wordsearch.ts:827-960`, `WordSearchPlayGrid.tsx:100-117`, `wordsearch-play.ts:553` | Админ хаахад тоглогчид "closed" эвент ирэхгүй; тэдний attempt auto-submitted болсон ч дэлгэц хэвээр, `findWord` чимээгүй `found:false` → "алдсан" гэж харагдана. Дахин ачаалж үр дүн рүү шилжих хүртэл мэдэхгүй. |
| P-7 | Дунд | `wordsearch-play.ts:502,495-503`; `generate/grading` | Үгийн ТЕКСТ+бүтэн `gridLetters` клиентэд очдог тул "координат нуух" (`:446-449`) cheat хамгаалалт ач холбогдолгүй: клиент дээр скриптээр бүгдийг олж болно. `findWord`-д rate limit байхгүй → brute-force ч боломжтой. Тэмцээний шударга байдал (оноо/тэргүүлэх) — бодлогын асуудал. |
| P-8 | Дунд | `wordsearch.ts:581-607`, `650-672`, `694-713` | Check→act транзакцгүй: unpublish/delete нь `wordsearchHasAttempts` шалгаад дараа нь UPDATE/DELETE хийдэг, харин `startWordSearchAttempt` зэрэг орвол (published→draft болсон ч in_progress attempt үлдэнэ → `closeWordSearch` draft-д татгалзана, attempt гацна). Цонх нарийн; publish ч 0 мөр өөрчлөгдсөн ч `ok` буцаана (`:606-607`). |
| P-9 | Бага | `wordsearch-words.ts:174-263` | `updateWord/toggleWordActive/deleteWord` id-д uuid шалгалтгүй (бусад action-д `isValidUuid` бий) → буруу id 22P02 → ерөнхий "алдаа гарлаа". |
| P-10 | Бага | `import-parse.ts:42-45`, `ImportWordsDialog.tsx:218-224`, `schema:67` | `dupKey` case-insensitive ангилал, DB UNIQUE литерал → "Нийслэл"/"нийслэл" нь anhaaruulga-д давхардал, бодитоор 2 мөр орно → "N шинэ" тоо буруу. |
| P-11 | Бага | `scripts/cleanup-wordsearch-instances.ts:125-131` | `tx.delete(table)` where-гүй: БҮХ байгууллагын puzzle/attempt-ийг устгана (multi-tenant). Prod DB-д `DATABASE_URL`-ээр ажиллуулбал эргэлт буцалтгүй; `--confirm` флаг асуултгүй. Хамгаалалт: dry-run, readline "yes" байгаа. |
| P-12 | Бага | `WordSearchPlayGrid.tsx:306`, `WordSearchResultClient.tsx:216` | `bg-green-600 text-white` dark-гүй; `text-[9px]`/`text-[10px]` arbitrary; `ReportClient:118 text-[10px]`; `ReportClient:47-50` `text-sky-500` гэх мэт палитр шууд. CLAUDE.md-ийн arbitrary-value дүрэм (өнгөнд) — хэмжээнд хамаарахгүй ч жижиг. |
| P-13 | Бага | `WordFormDialog.tsx:30-75`, `PuzzleForm.tsx:66-118`, `:78` | react-hook-form/`FormField` ашиглаагүй (CLAUDE.md validation конвенц); overlay `bg-black/50` (WordFormDialog:80, ImportWordsDialog:78). |
| P-14 | Бага | `WordSearchPlayGrid.tsx:259-269,245-272` | Pointer-only: гарын товчлуур/screen reader-гүй (a11y); нүд бүр `<div>`; тор нь aria-label-гүй. Таблын icon button-д `title` л (aria-label-гүй) — `WordSearchBankClient.tsx:136-151`, `ManageClient.tsx:86-132`. |
| P-15 | Бага | `WordSearchPlayGrid.tsx:187-197` | `setFoundCellColor`-г `setFoundColorByPlacement` updater дотор дуудсан (side-effect updater-т) — StrictMode-д давхар дуудагдана (идемпотент тул үр дагавар бага). |
| P-16 | Бага | `wordsearch-play.ts:128-135` (`WordSearchPlayGrid:128`) | Автомат дуусгалт амжилтгүй (`toast.error`) бол `autoSubmittedRef=true` хэвээр → дахин оролдохгүй (гараар "Дуусгах" ашиглана). |
| P-17 | Бага | `SSE route:35-58`, `wordsearch.ts:1068` | SSE нь puzzle status шалгахгүй (draft ч нээгдэнэ); оролцогчийг хасахад нээлттэй SSE холболт үргэлжилнэ (хасагдсан хүн leaderboard харсаар). `participant_removed` зөвхөн админ UI сонсдог. |
| P-18 | Бага | `wordsearch.ts:1009-1078` | Хасагдсан оролцогч дахин "Нэгдэх" дарж болно (зориуд). |
| P-19 | Бага | `wordsearch-import.ts:45-46` | Файл бүхлээр (≤10MB xlsx/zip) санах ойд уншиж parse; preview+commit хоёр удаа → zip-bomb/CPU. `.xls` OLE2 зөвшөөрөгдсөн; xlsx lib-ийн мөрийн хязгаар parse-аас ӨМНӨ байхгүй. |
| P-20 | Бага | `wordsearch.ts:204,97-104` | `Math.random` shuffle (seed-гүй) — детерминист дахин үүсгэх боломжгүй; зөвхөн тохиромжтой. Өөр асуудалгүй. |
| P-21 | Бага | `wordsearch-play.ts:690,684` | `tx.execute` raw `startedAt` STRING-ийг `new Date()`-ээр хөрвүүлнэ (Invalid Date бол NaN оноо); startWordSearchAttempt-д ижил арга баталгаажсан гэсэн коммент бий (`:395-398`). Бодитоор ажиллаж байгаа эсэх — Шалгах боломжгүй (DB ажиллуулаагүй). |
| P-22 | Бага | `wordsearch.ts:426-453` | `getPuzzles` placements тоог бүх puzzle-д нэг GROUP BY-аар татна — org-оор шүүгдсэн, хуудаслалтгүй (10 org-д хүрэлцээтэй). |
| P-23 | Бага | `ManageClient.tsx:97,107` | `hover:text-success`, `hover:text-warning` токенууд — globals.css-д `--success/--warning` 6 удаа тохирсон (`grep` count=6) тул бий; CLAUDE.md "--warning, --success дутуу" гэсэнтэй зөрнө (мэдээлэл хуучирсан байж болно). |
| P-24 | Бага | `ResultClient:34-36` vs `Report`/`leaderboard.ts:49` | Үр дүнд elapsed `Math.round`; оноо бутархай elapsed-ээр → харагдах хугацаа ба бонус бага зэрэг зөрнө (P-3-тай холбоотой). |
- **Эерэг баталгаа**: org шүүлт бүх action-д байна (жишээ `wordsearch.ts:161-162`, `play:458-461`, SSE `:35-40`); `findWord`/`submit` `FOR UPDATE`; close vs start `FOR UPDATE` mutual exclusion; `removeParticipant` атомик; зөвхөн эзэмшигч attempt-ээ харна (`play:465,552,664,742,813`); 0-д хуваалт `scoring.ts:31`, `NULLIF` тайланд; оролтын `uuid`/int хязгаар `findWordInputSchema:31-37`.

## 16. Уншсан файлууд
- [x] scripts/cleanup-wordsearch-instances.ts
- [x] src/app/(app)/(guarded)/wordsearch/[id]/play/_components/WordSearchLeaderboardPanel.tsx
- [x] src/app/(app)/(guarded)/wordsearch/[id]/play/_components/WordSearchPlayGrid.tsx
- [x] src/app/(app)/(guarded)/wordsearch/[id]/play/page.tsx
- [x] src/app/(app)/(guarded)/wordsearch/_components/WordFoundToast.tsx
- [x] src/app/(app)/(guarded)/wordsearch/attempts/[id]/_components/WordSearchResultClient.tsx
- [x] src/app/(app)/(guarded)/wordsearch/attempts/[id]/page.tsx
- [x] src/app/(app)/(guarded)/wordsearch/bank/_components/DeleteWordButton.tsx
- [x] src/app/(app)/(guarded)/wordsearch/bank/_components/ImportWordsDialog.tsx
- [x] src/app/(app)/(guarded)/wordsearch/bank/_components/WordFormDialog.tsx
- [x] src/app/(app)/(guarded)/wordsearch/bank/_components/WordSearchBankClient.tsx
- [x] src/app/(app)/(guarded)/wordsearch/bank/page.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/[id]/_components/PuzzleDetailClient.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/[id]/_components/WordSearchPreview.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/[id]/page.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/_components/WordSearchManageClient.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/new/_components/PuzzleForm.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/new/page.tsx
- [x] src/app/(app)/(guarded)/wordsearch/manage/page.tsx
- [x] src/app/(app)/(guarded)/wordsearch/report/_components/WordSearchReportClient.tsx
- [x] src/app/(app)/(guarded)/wordsearch/report/_components/WordSearchReportTables.tsx
- [x] src/app/(app)/(guarded)/wordsearch/report/page.tsx
- [x] src/app/api/wordsearch/[id]/stream/route.ts
- [x] src/app/api/wordsearch/import-template/route.ts
- [x] src/db/schema/wordsearch.ts
- [x] src/lib/validators/wordsearch.ts
- [x] src/lib/wordsearch/audience.ts
- [x] src/lib/wordsearch/colors.ts
- [x] src/lib/wordsearch/emitter.ts
- [x] src/lib/wordsearch/generate.test.ts
- [x] src/lib/wordsearch/generate.ts
- [x] src/lib/wordsearch/grading.test.ts
- [x] src/lib/wordsearch/grading.ts
- [x] src/lib/wordsearch/import-parse.ts
- [x] src/lib/wordsearch/leaderboard.ts
- [x] src/lib/wordsearch/live-leaderboard.ts
- [x] src/lib/wordsearch/normalize.ts
- [x] src/lib/wordsearch/phase.ts
- [x] src/lib/wordsearch/scoring.ts
- [x] src/lib/wordsearch/status.ts
- [x] src/lib/wordsearch/util.ts
- [x] src/lib/wordsearch/word-progress.ts
- [x] src/server/actions/wordsearch-import.ts
- [x] src/server/actions/wordsearch-play.ts
- [x] src/server/actions/wordsearch-report.ts
- [x] src/server/actions/wordsearch-words.ts
- [x] src/server/actions/wordsearch.ts
