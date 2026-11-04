# Модуль: Судалгаа (surveys)

## 1. Зорилго
Байгууллагын ажилтнуудаас санал цуглуулах хэрэгсэл. Тестээс (quiz) тусдаа — зөв хариулт, оноо, тэнцэх босго байхгүй (`src/db/schema/survey.ts:8`). `survey:manage` эрхтэй хүн судалгаа зохиож (4 төрлийн асуулт), хамрах хүрээ (бүгд/нэгж/албан тушаал/хүн) сонгож нийтэлнэ; оногдсон ажилтан хугацаан дотор хариулж, засаж болно; удирдагч нэгдсэн тайлан (оролцоо, тархалт, Likert дундаж, текст хариулт) харна. Нэр нууц горимд тайлан хариулагчийг задлахгүй.

## 2. Үйлдлүүд
- **Удирдагч (`survey:manage`)**: судалгаа үүсгэх (ноорог), ноорог засах, ноорог устгах, нийтлэх, хаах, дэлгэрэнгүй харах, тайлан харах.
- **Ажилтан (нэвтэрсэн хэн ч)**: өөрт оногдсон нийтлэгдсэн судалгааны жагсаалт харах, хариулах, хугацаа дуусаагүй бол хариултаа засах (дахин илгээх).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| R1 | Төлөв: `draft` / `published` / `closed`; шинэ судалгаа үргэлж `draft` | `src/db/schema/survey.ts:10`, `src/server/actions/survey.ts:135` |
| R2 | Хамрах хүрээ: `all` / `units` / `positions` / `users`; `all` бол `survey_targets` мөр үүсэхгүй | `src/db/schema/survey.ts:18`, `src/server/actions/survey.ts:78` |
| R3 | Асуултын төрөл: `single` / `multiple` / `likert` / `text` | `src/db/schema/survey.ts:27` |
| R4 | single/multiple асуулт ≥2 сонголттой байна | `src/lib/validators/survey.ts:35-38` |
| R5 | Likert: цэгийн тоо 2..10, min/max шошго заавал | `src/lib/validators/survey.ts:31,40-49` |
| R6 | Судалгаа ≥1 асуулттай; гарчиг ≤500, тайлбар ≤2000, асуулт ≤2000, сонголт ≤500 тэмдэгт | `src/lib/validators/survey.ts:57-66,20,27` |
| R7 | `all`-аас бусад хүрээнд ≥1 target заавал | `src/lib/validators/survey.ts:67-69` |
| R8 | Хоёул тавьсан бол `closesAt > opensAt` | `src/lib/validators/survey.ts:70-73` |
| R9 | `opensAt`/`closesAt` хоосон бол хугацаагүй (үргэлж нээлттэй) | `src/db/schema/survey.ts:53-55`, `src/server/actions/survey.ts:66-68` |
| R10 | Target-ийг сервер дахин баталгаажуулна: төрлийг `audienceType`-аас гаргаж (client-ийн `type`-д итгэхгүй), зөвхөн тухайн org-ийн unit/position/user id үлдээнэ; бүгд шүүгдвэл алдаа | `src/server/actions/survey.ts:73-104,118-121,348-351` |
| R11 | Зөвхөн `draft`-ыг засах/устгах/нийтлэх боломжтой | `src/server/actions/survey.ts:297,340,447,560` |
| R12 | Засварлахад асуулт (+cascade сонголт) болон target-уудыг бүгдийг устгаад дахин бичнэ (транзакц дотор) | `src/server/actions/survey.ts:353-410` |
| R13 | Хаах хугацаа өнгөрсөн судалгааг нийтлэхгүй; `opensAt` ирээдүйд байж болно | `src/server/actions/survey.ts:449-453` |
| R14 | Асуултгүй судалгааг нийтлэхгүй | `src/server/actions/survey.ts:455-459` |
| R15 | `closed` биш бүх төлөвийг (draft-ыг ч) хааж болно | `src/server/actions/survey.ts:523` |
| R16 | Хариулах цонх: `now < opensAt` → эхлээгүй; `now > closesAt` → дууссан; бусад үед нээлттэй | `src/server/actions/survey-take.ts:67-71` |
| R17 | Хариулах/засах нөхцөл (сервер): `status=published` + targeting тохирох + цонх нээлттэй | `src/server/actions/survey-take.ts:289-301` |
| R18 | Нэг хүн нэг хариулт: UNIQUE(survey_id, user_id); байвал submittedAt шинэчилж, хуучин answer-уудыг устгаад шинээр бичнэ (транзакц) | `src/db/schema/survey.ts:148`, `src/server/actions/survey-take.ts:373-412` |
| R19 | Хариултыг асуултын төрлөөр сервер баталгаажуулна: single → зөвхөн хүчинтэй option-ий эхнийх; multiple → давхардалгүй хүчинтэй option-ууд; likert → 1..likertPoints (null бол 5); text → trim хоосон биш. `isRequired` асуулт хоосон бол бүх хариултыг татгалзана | `src/server/actions/survey-take.ts:332-370` |
| R20 | Хариултын оролт: ≤500 answer, text ≤5000, likert 1..10 | `src/lib/validators/survey-response.ts:13-21` |
| R21 | Targeting (уншихад задлана, snapshot биш): `all` → org-ийн идэвхтэй бүх хэрэглэгч; `users` → идэвхтэй хэрэглэгч; `units`/`positions` → `user_org_units`-аар шууд гишүүнчлэл (дэд нэгж хамаарахгүй) | `src/lib/survey/targeting.ts:12-51` |
| R22 | Урвуу targeting: хэрэглэгчийн unit/position түлхүүрээр `survey_targets` тулгана; `all`-ыг тусад нь нэмнэ | `src/lib/survey/targeting.ts:54-117`, `src/server/actions/survey-take.ts:83-95` |
| R23 | Тайлан: оролцоо % = round(responded/totalTargets×100), max 100; totalTargets=0 бол 0 | `src/server/actions/survey-report.ts:218` |
| R24 | Тайлан: option % = round(count / тухайн асуултад хариулсан distinct response × 100) (multiple-д нийлбэр 100-аас их байж болно) | `src/server/actions/survey-report.ts:143,155-163` |
| R25 | Likert дундаж 1 оронтой бутархайгаар бөөрөнхийлнө; тархалт 1..points | `src/server/actions/survey-report.ts:56,164-178` |
| R26 | Нэр нууц: `user_id` ҮРГЭЛЖ хадгалагдана, гэхдээ тайлан нэр татахгүй, текст хариултад `respondentName=null` | `src/db/schema/survey.ts:131-132`, `src/server/actions/survey-report.ts:108-118,185` |
| R27 | `isMandatory` нь зөвхөн сануулга (мэдэгдлийн текст + badge) — системийн хандалт хаахгүй | `src/server/actions/survey.ts:477-490`, `SurveyForm.tsx:193` |

## 4. Төлөвийн шилжилт
| Шилжилт | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (шинэ) → draft | `survey:manage` | Zod + target баталгаажилт | `src/server/actions/survey.ts:108-200` |
| draft → published | `survey:manage` | status=draft, closesAt өнгөрөөгүй, ≥1 асуулт | `src/server/actions/survey.ts:433-510` |
| draft/published → closed | `survey:manage` | status≠closed | `src/server/actions/survey.ts:512-547` |
| draft → (устгах) | `survey:manage` | status=draft (hard delete, cascade) | `src/server/actions/survey.ts:549-580` |
| published (цонх) → "дууссан" | автомат биш — `closesAt` өнгөрөхөд status `published` хэвээр, зөвхөн цонхны шалгалтаар хаагдана | `src/server/actions/survey-take.ts:67-71` |

closed → бусад төлөв рүү буцах зам байхгүй.

## 5. Файлууд
- **routes**: `src/app/(app)/(guarded)/surveys/page.tsx`, `surveys/[id]/respond/page.tsx`, `surveys/manage/page.tsx`, `surveys/manage/new/page.tsx`, `surveys/manage/[id]/page.tsx`, `surveys/manage/[id]/edit/page.tsx`, `surveys/manage/[id]/report/page.tsx`
- **components**: `surveys/_components/MySurveyList.tsx`, `surveys/[id]/respond/_components/SurveyRespondClient.tsx`, `surveys/manage/_components/SurveyManageClient.tsx`, `surveys/manage/new/_components/{SurveyForm,QuestionBuilder,SurveyAudienceSelector}.tsx`, `surveys/manage/[id]/report/_components/{SurveyReportClient,SurveyBarChart}.tsx`
- **actions**: `src/server/actions/survey.ts`, `survey-take.ts`, `survey-report.ts`
- **validators**: `src/lib/validators/survey.ts`, `src/lib/validators/survey-response.ts`
- **schema**: `src/db/schema/survey.ts`
- **lib**: `src/lib/survey/targeting.ts`
- Холбогдох гадаад файл: `src/lib/rbac/index.ts`, `src/lib/notify.ts`, `src/lib/audit` (`writeAuditLog`), `src/lib/default-roles.ts:24`, `scripts/seed.ts:141,268`, `src/components/layout/sidebar.tsx:163-164`, `Dockerfile:42`, `docker-compose.yml:33`

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Гол багана | FK / cascade | Unique / index | org_id |
|---|---|---|---|---|
| `surveys` | title, description, audience_type, is_anonymous, is_mandatory, opens_at?, closes_at?, status, created_by | organization→cascade, created_by→users restrict | idx(org, status) | Тийм |
| `survey_questions` | text, type, is_required, sort_order, likert_points?, likert_min/max_label? | survey→cascade, org→cascade | idx(survey, sort) | Тийм |
| `survey_question_options` | text, sort_order | question→cascade, org→cascade | idx(question, sort) | Тийм |
| `survey_targets` | target_type(unit/position/user), target_id (FK-гүй uuid) | survey→cascade, org→cascade | idx(survey) — UNIQUE байхгүй | Тийм |
| `survey_responses` | user_id, submitted_at, updated_at | survey→cascade, user→cascade, org→cascade | UNIQUE(survey_id, user_id) | Тийм |
| `survey_answers` | question_id, answer_option_id?, answer_text?, answer_likert? | response→cascade, question→cascade, option→cascade | idx(response), idx(question) | Тийм |

Байршил: `src/db/schema/survey.ts:42-179`. Migration файл байхгүй (db:push-ээр).

## 7. Server action / API route
| Action | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `createSurvey` (`survey.ts:108`) | Ноорог үүсгэх + асуулт/сонголт/target | `survey:manage` | Тийм (session orgId) | Тийм | `/surveys/manage` |
| `getSurveyForEdit` (`survey.ts:290`) | Засах өгөгдөл (draft л) | `survey:manage` | Тийм | — | — |
| `updateSurvey` (`survey.ts:329`) | Ноорог засах (replace) | `survey:manage` | Тийм (status шалгалт транзакцаас гадуур) | Тийм | `/surveys/manage`, `/surveys/manage/[id]` |
| `publishSurvey` (`survey.ts:433`) | Нийтлэх + мэдэгдэл | `survey:manage` | Тийм | Үгүй | `/surveys/manage`, `/surveys` |
| `closeSurvey` (`survey.ts:512`) | Хаах | `survey:manage` | Тийм | Үгүй | `/surveys/manage`, `/surveys` |
| `deleteSurveyDraft` (`survey.ts:549`) | Ноорог устгах | `survey:manage` | Тийм | Үгүй (нэг DELETE + cascade) | `/surveys/manage` |
| `getSurveys` (`survey.ts:584`) | Удирдах жагсаалт | `survey:manage` | Тийм | — | — |
| `getSurveyDetail` (`survey.ts:637`) | Дэлгэрэнгүй | `survey:manage` | Тийм | — | — |
| `getSurveyTargetOptions` (`survey.ts:652`) | Нэгж/албан тушаал/хэрэглэгч сонголт | `survey:manage` | Тийм | — | — |
| `getMySurveys` (`survey-take.ts:75`) | Миний судалгаа | `requireSession` + targeting | Тийм | — | — |
| `getSurveyForResponse` (`survey-take.ts:160`) | Бөглөх өгөгдөл + өмнөх хариулт | `requireSession` + targeting + цонх | Тийм | — | — |
| `submitResponse` (`survey-take.ts:271`) | Хариулт upsert | `requireSession` + targeting + цонх | Тийм | Тийм | `/surveys` |
| `getSurveyReport` (`survey-report.ts:58`) | Тайлан | `survey:manage` | Тийм | — | — |

API route байхгүй. Audit log: created/updated/published/closed/deleted (`survey.ts:184,412,466,530,564`). Хариулт илгээхэд audit бичихгүй.

## 8. Background / цагийн ажил
Байхгүй. Хугацаа дуусалт lazy: хүсэлт бүрт `windowState()`-ээр тооцно (`survey-take.ts:67`); status автоматаар `closed` болохгүй.

## 9. Мэдэгдэл
- `publishSurvey` → оногдсон бүх идэвхтэй хэрэглэгчид (`resolveSurveyTargetUserIds`), type `survey.published`, гарчиг "Заавал судалгаа"/"Шинэ судалгаа", link `/surveys`. Fire-and-forget IIFE (`src/server/actions/survey.ts:479-502`). Нийтлэгч өөрөө `notify`-д хасагдана (`src/lib/notify.ts:19`). Body-д actor нэр байхгүй (CLAUDE.md "always include actor name" конвенцоос зөрнө).
- Хаах, хариулах, хугацаа дуусахад мэдэгдэл байхгүй.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR | нэгжийн удирдлага | энгийн ажилтан | тест өгөгч |
|---|---|---|---|---|---|---|
| Удирдах (үүсгэх/засах/нийтлэх/хаах/устгах/тайлан) — `survey:manage` | Тийм (bypass) | Тийм (`default-roles.ts:24`) | Үгүй | Үгүй (unit-scope эрх байхгүй) | Үгүй | Үгүй |
| Оногдсон судалгаа харах/хариулах — session + targeting | Тийм* | Тийм* | Тийм* | Тийм* | Тийм* | Шалгах боломжгүй (quiz:take gate `/quiz` руу хумидаг гэж memory-д бичигдсэн; энэ модулийн кодоос шалгаагүй) |

\* Зөвхөн өөрт оногдсон, `published` судалгаа.

## 11. Хэрэглэгчийн урсгалууд
**А. Судалгаа үүсгэх**: Sidebar "Судалгаа удирдах" → `/surveys/manage` → "Шинэ судалгаа" → `/surveys/manage/new` (page `requirePermission`) → `SurveyForm` дээр гарчиг, тохиргоо, хугацаа, хүрээ, асуулт → client `validate()` (`SurveyForm.tsx:58-81`) → `createSurvey` → `requirePermission("survey:manage")` → Zod → target org баталгаажилт → транзакцаар surveys/questions/options/targets insert → audit → revalidate → toast + `/surveys/manage` руу.

**Б. Нийтлэх**: Жагсаалт → Globe товч → ConfirmDialog → `publishSurvey` → эрх → draft/closesAt/асуулт шалгалт → status=published → audit → оногдсон хүмүүст notify → refresh.

**В. Хариулах**: Мэдэгдэл эсвэл sidebar "Миний судалгаа" → `/surveys` (`getMySurveys`, 4 бүлэг: хариулах/эхлээгүй/хариулсан/дууссан) → "Хариулах" → `/surveys/[id]/respond` (`getSurveyForResponse`: published, targeting, цонх; өмнөх хариулт preload) → client required шалгалт → `submitResponse` → сервер дахин бүх шалгалт + төрлөөр баталгаажилт → транзакц upsert → toast → `/surveys`.

**Г. Тайлан**: Жагсаалт (draft биш) → BarChart товч → `/surveys/manage/[id]/report` → `getSurveyReport` → оролцооны 3 метрик + асуулт бүрийн тархалт/дундаж/текст.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/surveys` | Миний судалгаа | `getMySurveys` | Хариулах/засах линк | Нэвтэрсэн бүх хүн | Sidebar "Миний судалгаа", мэдэгдэл |
| `/surveys/[id]/respond` | Бөглөх | `getSurveyForResponse` | Илгээх/шинэчлэх | Оногдсон хүн; эс бөгөөс алдааны карт | `/surveys` карт |
| `/surveys/manage` | Удирдах жагсаалт (mobile карт + хүснэгт) | `getSurveys` | Харах/тайлан/засах/нийтлэх/устгах/хаах | `survey:manage` (бусад → `/forbidden`) | Sidebar "Судалгаа удирдах" |
| `/surveys/manage/new` | Үүсгэх | `getSurveyTargetOptions` | Ноорог хадгалах | `survey:manage` | Жагсаалтын товч |
| `/surveys/manage/[id]` | Дэлгэрэнгүй (meta + асуултууд) | `getSurveyDetail` | Засах (draft) | `survey:manage` | Eye товч |
| `/surveys/manage/[id]/edit` | Ноорог засах | `getSurveyForEdit` + options | Хадгалах | `survey:manage`; draft биш → 404 | Pencil товч |
| `/surveys/manage/[id]/report` | Тайлан | `getSurveyReport` | — | `survey:manage`; алдаа бүр → `/forbidden` | BarChart товч |

## 13. Бусад модультай хамаарал
- `users`, `user_org_units`, `org_units`, `positions` — targeting (`src/lib/survey/targeting.ts`, `src/server/actions/survey.ts:82`).
- Notifications (`src/lib/notify.ts`), audit log (`writeAuditLog`).
- Quiz модулийн targeting хэв маягийг хуулбарласан (`survey.ts:70-72` тайлбар) — хуваалцсан код биш.
- Shared компонентууд: PageHeader, StatusBadge, EmptyState, ConfirmDialog, DataCardField.

## 14. Хэрэгжилтийн байдал
- Үүсгэх/засах/нийтлэх/хаах/устгах, хариулах/засах, тайлан — **бүрэн** (дээрх action-ууд).
- Хугацаа дуусахад автомат `closed` — **хэрэгжээгүй** (lazy цонх л).
- Тайлан экспорт (Excel/CSV) — **байхгүй**.
- Ажилтан хаагдсан (`closed`) судалгаагаа харах — **боломжгүй**: `getMySurveys` зөвхөн `published` (`survey-take.ts:89,103`).
- Хариулаагүй хүмүүст сануулга дахин илгээх — **байхгүй**.
- Нэгж сонгоход дэд нэгжүүд хамрагдах — **байхгүй** (шууд гишүүнчлэл, `targeting.ts:40-49`).
- Form нь react-hook-form/FormField/zodResolver конвенц ашиглаагүй, гараар state + validate (`SurveyForm.tsx:45-81`); серверийн `fieldErrors`-ийг талбарт буулгахгүй (`SurveyForm.tsx:118-122`).

## 15. Анзаарсан асуудлууд
1. **Дунд — Нэр нууц горимын UI мэдэгдэл бодит байдалтай зөрнө.** `SurveyForm.tsx:178` "Хариултыг хэн өгснийг бүртгэхгүй" гэдэг ч `survey_responses.user_id` NOT NULL, үргэлж хадгалагдана (`src/db/schema/survey.ts:131-143`). DB хандалттай хүн хэн юу хариулсныг холбож чадна. Давтах: нэр нууц судалгаа бөглөөд `survey_answers JOIN survey_responses` → user_id харагдана. Ажилтанд зориулсан текст (`SurveyRespondClient.tsx:104`) "харуулахгүй" гэсэн нь зөв, удирдагчийн текст буруу.
2. **Дунд — Нэр нууц тайлангийн бага-n de-anonymization.** Хамгийн бага хариулагчийн босго байхгүй (`survey-report.ts:58-221`). `audienceType=users` + 1–2 хүн сонгоход нэр нууц тайлан тухайн хүний хариултыг шууд илчилнэ. Мөн текст хариултууд DB-ийн дарааллаар (`survey-report.ts:181-186`) — асуулт хооронд ижил дарааллаар гарвал нэг хүний хариултуудыг холбох боломжтой (холих/эрэмбэлэх байхгүй). Давтах: 1 хүнд оноосон нэр нууц судалгаа нийтэлж, хариулаад тайлан нээх.
3. **Дунд — `publishSurvey` race/давхар нийтлэлт.** Status шалгалт (`survey.ts:447`) ба UPDATE (`survey.ts:461-464`) атомик биш, UPDATE-д `status='draft'` нөхцөл байхгүй, транзакц байхгүй. Зэрэг 2 дуудлага → 2 audit, бүх хүнд 2 мэдэгдэл. Давтах: Нийтлэх товчийг хоёр таб дээр зэрэг дарах.
4. **Дунд — `updateSurvey` TOCTOU.** Draft шалгалт транзакцаас гадуур (`survey.ts:334-340`), транзакц доторх UPDATE/DELETE status нөхцөлгүй (`survey.ts:355-370`). Засвар ба нийтлэлт зэрэг явбал нийтлэгдсэн судалгааны асуултууд солигдож (cascade-аар байгаа хариултууд устах) болзошгүй. Давтах: edit хадгалах + publish-ийг зэрэг.
5. **Бага — draft-ыг шууд `closed` болгож болно.** `closeSurvey` зөвхөн `closed` эсэхийг шалгана (`survey.ts:523`); UI draft-д хаах товч харуулахгүй (`SurveyManageClient.tsx:137`) ч сервер зөвшөөрнө. Нийтлэгдээгүй "хаагдсан" судалгаа үүснэ.
6. **Бага — Timezone: datetime-local серверийн TZ-ээр задлагдана.** `toDate()` `new Date("yyyy-MM-ddTHH:mm")` (`survey.ts:66-68`), `toDatetimeLocal` серверийн local цаг (`survey.ts:225-228`). Docker-д `TZ=Asia/Ulaanbaatar` (`Dockerfile:42`, `docker-compose.yml:33`) тул prod-д зөв, гэхдээ TZ тохируулаагүй орчинд (dev/өөр хост) 8 цагийн зөрүү. Мөн client validate (`SurveyForm.tsx:62`) браузерын TZ-ээр.
7. **Бага — Хаагдсан судалгаа ажилтны жагсаалтаас бүрмөсөн алга болно.** `getMySurveys` `status='published'` л (`survey-take.ts:89,103`), тиймээс "Хугацаа дууссан"/"Хариулсан" бүлэгт admin хаасан судалгаа харагдахгүй.
8. **Бага — Мэдэгдэлд actor нэр байхгүй** (`survey.ts:488-490`), CLAUDE.md конвенц зөрчил. Мөн `Promise.all(userIds.map(notify))` — 200 хэрэглэгчид 200 тусдаа INSERT (`survey.ts:491-501`); алдаа гарвал IIFE-ийн unhandled rejection (`void (async…)` дотор try/catch байхгүй; `notify` өөрөө try-тэй тул голдуу аюулгүй, харин `resolveSurveyTargetUserIds` алдаа барихгүй).
9. **Бага — Шууд бичигдсэн өнгө.** `SurveyBarChart.tsx:17,23-28` (`#6366f1`, `#334155`, `#ffffff` г.м. hex, inline style), `SurveyReportClient.tsx:100` (`#8b5cf6`). Design token ашиглаагүй, brand accent-ыг дагахгүй. `SurveyRespondClient.tsx:166,190` `accent-[var(--primary)]` arbitrary value.
10. **Бага — Тайлангийн хуудас ямар ч алдааг `/forbidden` болгоно** (`report/page.tsx:18`) — олдоогүй/DB алдааг "эрхгүй" гэж харуулна. Мөн бүх action `catch {}` нь FORBIDDEN-ийг ерөнхий алдааны мессеж болгож нуудаг (`survey.ts:197` г.м.).
11. **Бага — `survey_targets` UNIQUE байхгүй, `target_id` FK-гүй** (`src/db/schema/survey.ts:114-128`). Сервер `Set`-ээр давхардал арилгадаг (`survey.ts:79`) тул одоогоор асуудалгүй; устгагдсан нэгж/албан тушаалын мөр орхигдоно.
12. **Бага — Likert `likertPoints` null үед 5 гэж таамаглана** (`survey-take.ts:354`, `survey-report.ts:165`) — validator шаарддаг тул онолын хувьд л.
13. **Мэдээлэл — RLS байхгүй**, зөвхөн app-level `organization_id` шүүлтүүр; энэ модулийн бүх query org-оор шүүгдсэн (шалгасан). `getSurveys`/`getMySurveys`-ийн count query-ууд (`survey.ts:599-608`, `survey-take.ts:114-117`) org шүүлтүүргүй ч org-оор шүүгдсэн id жагсаалтаар хязгаарлагдсан — аюулгүй.

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/surveys/[id]/respond/_components/SurveyRespondClient.tsx
- [x] src/app/(app)/(guarded)/surveys/[id]/respond/page.tsx
- [x] src/app/(app)/(guarded)/surveys/_components/MySurveyList.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/[id]/edit/page.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/[id]/page.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/[id]/report/_components/SurveyBarChart.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/[id]/report/_components/SurveyReportClient.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/[id]/report/page.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/_components/SurveyManageClient.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/new/_components/QuestionBuilder.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/new/_components/SurveyAudienceSelector.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/new/_components/SurveyForm.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/new/page.tsx
- [x] src/app/(app)/(guarded)/surveys/manage/page.tsx
- [x] src/app/(app)/(guarded)/surveys/page.tsx
- [x] src/db/schema/survey.ts
- [x] src/lib/survey/targeting.ts
- [x] src/lib/validators/survey-response.ts
- [x] src/lib/validators/survey.ts
- [x] src/server/actions/survey-report.ts
- [x] src/server/actions/survey-take.ts
- [x] src/server/actions/survey.ts
