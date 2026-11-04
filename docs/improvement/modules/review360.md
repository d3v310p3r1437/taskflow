# Модуль: review360 (360° санал)

Холбогдох гадаад файл (уншсан): `src/lib/rbac/index.ts` (getUnitScopeIds:175, requirePermission:211, requireAnyPermission:140), `scripts/seed.ts:142-143,269`, `src/lib/default-roles.ts:25`, `src/components/layout/sidebar.tsx:131-132,241`, `src/app/(app)/(guarded)/settings/page.tsx:30`.

## 1. Зорилго
Нэг ажилтныг (subject) олон талаас — өөрөө (self), удирдлага (manager), хамт олон (peer), дэд ажилтан (report) — ур чадвар бүрээр 1–5 оноогоор үнэлүүлж, нэр нууцалсан нэгдсэн дундаж + зөрүү (self − бусад) + нээлттэй текст саналаар тайлагнана. `performance_evaluations`-аас бүрэн ТУСДАА давхарга (`src/db/schema/review360.ts:7-11`). Оноо нь composite/цол/KPI-д ороогүй, зөвхөн хөгжлийн санал.

## 2. Үйлдлүүд
- Админ/нэгжийн менежер: ур чадвар CRUD (нэмэх/засах/идэвхгүй/эрэмбэ), 360° мөчлөг үүсгэх, subject нэмэх/хасах, үнэлэгч (manager/peer/report) томилох, мөчлөг эхлүүлэх/хаах, үр дүн үзэх.
- Үнэлэгч (бүх ажилтан): өөрт томилогдсон саналаа харах, оноо+текст илгээх/(мөчлөг active үед) дахин засах.
- Subject: өөрийн үр дүнг харах (UI холбоосгүй, доорх асуудал 15.2).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 3.1 | Мөчлөгийн оролт: title 1–500, огноо `periodEnd >= periodStart` (string харьцуулалт, YYYY-MM-DD), `minResponses` int 2..50, default 3 | `review-cycles.ts:71-83,369-372` |
| 3.2 | Босгын доод хязгаар 2: 1 бол ганц үнэлэгч аватарыг илчлэх тул хориглосон | `review-cycles.ts:76-78` |
| 3.3 | Subject нэмэхэд зөвхөн тухайн org-ийн ИДЭВХТЭЙ (users.is_active + activeProfileFilter) ажилтан; `:unit` менежер зөвхөн PRIMARY нэгж нь scope-д байгаа (fail-closed, primary-гүй хасагдана) | `review-cycles.ts:87-106,427-430`, `scope.ts:40-58` |
| 3.4 | Subject бүрд self assignment автомат (reviewer=subject), транзакцад, onConflictDoNothing | `review-cycles.ts:432-452` |
| 3.5 | Closed мөчлөгт subject нэмэх/үнэлэгч өөрчлөх хориг | `review-cycles.ts:425,629` |
| 3.6 | Subject хасах: зөвхөн draft; assignments CASCADE-аар устна | `review-cycles.ts:490-495`, schema:121-122 |
| 3.7 | Үнэлэгч томилох: self-ээс бусад relationship (manager/peer/report); subject өөрөө reviewer байж болохгүй | `review-cycles.ts:606-610,633` |
| 3.8 | UNIQUE(subject_id, reviewer_user_id): нэг хүн нэг subject-д ганц relationship; өөр төрлөөр томилогдсоныг дахин нэмэхийг тодорхой татгалзана | `review360.ts:130`, `review-cycles.ts:639-664` |
| 3.9 | draft: тухайн relationship-ийн жагсаалтыг яг синк (нэмэх+хасах); active: зөвхөн нэмнэ (хасахгүй) | `review-cycles.ts:666-672` |
| 3.10 | Peer тоо 2..5 (эцсийн тоогоор; 0 бол зөвшөөрнө) | `review360.ts:42-43`, `review-cycles.ts:675-685` |
| 3.11 | Мөчлөг эхлүүлэхэд ≥1 subject шаардана (peer/manager байгаа эсэх шалгахгүй) | `review-cycles.ts:754-758` |
| 3.12 | Санал өгөх: reviewer_user_id = session ба мөчлөг active; бусад үед "олдсонгүй" | `review-take.ts:102-124,135,206` |
| 3.13 | Оноо int 1..5 (coerce, zod); БҮХ идэвхтэй ур чадварт оноо шаардана; идэвхгүй/гадаад competencyId чимээгүй хаяна | `validators/review.ts:9-22`, `review-take.ts:210-230` |
| 3.14 | Текст strengths/improvements ≤2000, trim, хоосон → null | `validators/review.ts:20-21`, `review-take.ts:232-233` |
| 3.15 | Дахин илгээх = answers DELETE + INSERT, comment upsert, status=submitted, нэг транзакц | `review-take.ts:235-260` |
| 3.16 | Дундаж = Σ/n, 1 орны `Math.round(x*10)/10` (float); self = эхний score | `review-report.ts:77-78,198` |
| 3.17 | peer/report бүлэг submitted < minResponses бол нуусан (avg=null, hidden=true); self ба manager босгонгүй (manager нэг хүн байвал оноо шууд илэрнэ) | `review-report.ts:157-158,204-212` |
| 3.18 | "Бусад дундаж" = manager+харагдаж байгаа peer/report-ийн БҮХ score-ын нэгдсэн дундаж (reviewer-ээр жинлэхгүй, нуусан бүлгийг оруулахгүй); нийт non-self submitted ≥ minResponses үед л | `review-report.ts:218-224` |
| 3.19 | Зөрүү gap = self − othersAvg (1 орон) | `review-report.ts:224` |
| 3.20 | Нээлттэй текст: non-self submitted нийт ≥ minResponses үед л, нэргүй массив; self текст тусад нь | `review-report.ts:160-161,277-281` |
| 3.21 | Self-view: бүлгийн count=0, progress=[] (бүлгээр задрал хориг), зөвхөн нийт assigned/submitted | `review-report.ts:203,244-251` |
| 3.22 | Үр дүн үзэх эрх: subject өөрөө ЭСВЭЛ resolveReviewScope (super-admin/review:manage → бүгд; :unit → subject primary нэгж scope-д) | `review-report.ts:112-118` |
| 3.23 | Мутаци (start/close/remove/subject нэмэх) эрх: review:manage ЭСВЭЛ мөчлөгийн үүсгэгч; харах эрх = мутаци эрх ∪ scope доторх subject-тэй мөчлөг | `review-cycles.ts:170-191` |
| 3.24 | Ур чадвар нэр 1–200, тайлбар ≤500; sortOrder = одоогийн тоо (шинээр); reorder = индексээр | `review-competencies.ts:25-28,101,233-240` |
| 3.25 | Ур чадвар устгах action байхгүй — зөвхөн is_active toggle (хариулттай ур чадвар тайланд хэвээр) | `review-competencies.ts:188-224`, `review-report.ts:189` |

## 4. Төлөвийн шилжилт
Мөчлөг (`review_cycles.status`): `draft → active → closed` (буцах, дахин нээх байхгүй).
| Шилжилт | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| draft→active | review:manage эсвэл үүсгэгч | ≥1 subject | `review-cycles.ts:744-763` |
| active→closed | мөн адил | status==="active" | `review-cycles.ts:809-821` |

Assignment (`status`): `pending → submitted` (submitReview; буцахгүй, active үед дахин засаж болно) `review-take.ts:256-259`.
Тэмдэглэл: UPDATE нь `WHERE status=` нөхцөлгүй (race, 15.8). Төлвийн CHECK constraint DB-д байхгүй (varchar).

## 5. Файлууд
- Routes: `src/app/(app)/(guarded)/evaluations/360/page.tsx` (жагсаалт), `[id]/page.tsx` (дэлгэрэнгүй), `my/page.tsx`, `review/[assignmentId]/page.tsx`, `result/[subjectId]/page.tsx`, `src/app/(app)/(guarded)/settings/competencies/page.tsx`
- Components: `360/_components/ReviewCyclesClient.tsx`, `360/[id]/_components/ReviewCycleDetailClient.tsx`, `360/my/_components/MyReviewsClient.tsx`, `360/review/[assignmentId]/_components/ReviewFormClient.tsx`, `360/result/[subjectId]/_components/ReviewResultClient.tsx`, `ReviewGroupedBarChart.tsx`, `settings/competencies/_components/CompetenciesClient.tsx`
- Actions: `src/server/actions/review-cycles.ts`, `review-take.ts`, `review-report.ts`, `review-competencies.ts`
- Validators: `src/lib/validators/review.ts` (зөвхөн санал илгээх; мөчлөг/ур чадварын schema action дотор inline)
- Schema: `src/db/schema/review360.ts`
- Lib: `src/lib/review/scope.ts` ("use server" биш helper)
- Scripts: `scripts/seed.ts` (эрх). Тусдаа seed-д ур чадвар үүсгэдэггүй (Шалгах боломжгүй: org үүсгэх seed-д идэвхтэй ур чадвар байгаа эсэх — grep хийгээгүй).

## 6. Өгөгдлийн хүснэгтүүд (`review360.ts`)
| Хүснэгт | Гол багана | FK / Unique | organization_id |
|---|---|---|---|
| review_competencies:48 | name, description, sort_order, is_active | org CASCADE; idx(org, sort) | тийм |
| review_cycles:68 | title, period_start/end (date), min_responses(def 3), status varchar, created_by | org CASCADE; created_by RESTRICT | тийм |
| review_subjects:92 | cycle_id, subject_user_id | cycle CASCADE, user CASCADE; UQ(cycle_id, subject_user_id) | тийм |
| review_assignments:115 | subject_id, reviewer_user_id, relationship, status(def pending) | subject CASCADE, user CASCADE; UQ(subject_id, reviewer_user_id) | тийм |
| review_answers:142 | assignment_id, competency_id, score int | assignment CASCADE, competency CASCADE; UQ(assignment_id, competency_id) | тийм |
| review_comments:165 | assignment_id, strengths, improvements | assignment CASCADE; UQ(assignment_id) | тийм |
Анхаар: competency CASCADE — ур чадвар физик устгавал (action байхгүй, гэхдээ DB-ээр) бүх хариулт устна. score 1–5-д CHECK байхгүй. reviewer→user CASCADE: ажилтан устахад түүний санал алга болж дундаж өөрчлөгдөнө (хэрэглэгч ерөнхийдөө soft-deactivate).

## 7. Server action
Бүгд `"use server"`. orgId нь `getSessionOrgId()`-ээс (client-ээс авахгүй).
| Action | Эрх | Org шүүлт | Tx | Revalidate |
|---|---|---|---|---|
| getReviewCycles `review-cycles.ts:195` | review:manage / :unit (requireReviewManager) | тийм | – | – |
| getReviewCycleById:275 | мөн, + canViewCycle | тийм | – | – |
| createReviewCycle:363 | requireReviewManager | тийм | үгүй (1 insert) | /evaluations/360 |
| addReviewSubjects:415 | manager + canMutate + scope | тийм | тийм (subjects+self) | /evaluations/360/{id} |
| removeReviewSubject:478 | canMutate, draft | тийм | үгүй | тийм |
| getReviewerSuggestions:511 | canView + subject scope | тийм | – | – |
| setReviewers:598 | canView + subject scope | тийм | тийм (delete+insert), урьдчилсан уншилт ТҮҮНЭЭС ГАДУУР | тийм |
| startReviewCycle:744 / closeReviewCycle:809 | canMutate | тийм | үгүй | 2 path |
| getReviewOrgUsers:847, getReviewSubjectCandidates:874 | requireReviewManager | тийм | – | – |
| getMyReviewAssignments / getReviewForm / submitReview `review-take.ts:54/128/192` | зөвхөн session (reviewer=session) | тийм | submit: тийм | /evaluations/360/my |
| getReviewResult `review-report.ts:82` | subject өөрөө эсвэл scope | тийм | – | – |
| ур чадвар CRUD `review-competencies.ts` | `requirePermission("review:manage")` (`:unit` нэмэлгүй) | тийм (toggle: WHERE-д org үгүй, өмнө нь шалгана :199) | reorder: тийм | /settings/competencies |
| getActiveReviewCompetencies:55 | зөвхөн session org | тийм | – | – |
API route байхгүй.

## 8. Background / SSE / lazy check
Байхгүй. Хугацаа (period_end) өнгөрөхөд мөчлөг автоматаар хаагдахгүй — зөвхөн гараар (15.9).

## 9. Мэдэгдэл
| Үед | Хэнд | Байршил |
|---|---|---|
| Мөчлөг эхлэх | Тухайн мөчлөгийн бүх DISTINCT reviewer (self-үүд орно; actor өөрөө алгасагдана) — `type: review.cycle_started`, fire-and-forget | `review-cycles.ts:777-794` |
| Active үед шинэ үнэлэгч нэмэгдэх | шинэ reviewer бүр `review.assigned` (actorId, void notify) | `review-cycles.ts:706-719` |
Байхгүй: санал илгээсэн, мөчлөг хаагдсан, үр дүн бэлэн боллоо (subject-д), active үед subject нэмэхэд self assignment-ийн мэдэгдэл. Мөн audit log: created/subjects_added/reviewers_set/started/closed + competency created/updated/toggled (`writeAuditLog`). Санал илгээх, ур чадвар reorder, subject хасах-д audit алга.

## 10. Үүрэг × үйлдэл
| Үйлдэл | super-admin | org-admin (review:manage) | :unit менежер (review:manage:unit) | Энгийн ажилтан | Subject өөрөө |
|---|---|---|---|---|---|
| Ур чадвар CRUD | тийм | тийм | үгүй | үгүй | үгүй |
| Мөчлөг үүсгэх | тийм | тийм | тийм (өөрийн үүсгэсэн л мутаци) | үгүй | үгүй |
| Мөчлөг харах | бүгд | бүгд | үүсгэсэн ∪ scope subject-тэй (scope subject-ийг л) | үгүй | үгүй |
| Start/close/subject нэмэх-хасах | тийм | тийм | зөвхөн үүсгэгч бол | үгүй | үгүй |
| Үнэлэгч томилох | тийм | тийм | харах эрхтэй + subject scope-д | үгүй | үгүй |
| Санал өгөх | томилогдсон бол | томилогдсон бол | томилогдсон бол | томилогдсон бол | self assignment |
| Үр дүн үзэх | бүгд | бүгд | scope subject | үгүй | өөрийнхөө (URL-аар) |
super-admin нь `isSuperAdmin()`-ээр тусад нь шалгагдана (`scope.ts:25`); org-admin default role `review:manage` авна (`default-roles.ts:25`, `seed.ts:269`). `:unit` эрх default role-д ороогүй (custom role).

## 11. Хэрэглэгчийн урсгал
1. Админ `/settings/competencies` → ур чадвар нэмнэ (`createReviewCompetency`, review:manage, org-д sortOrder=count).
2. `/evaluations/360` → "Мөчлөг үүсгэх" форм (client шалгалт: title/огноо) → `createReviewCycle` (zod, status=draft, audit) → `/evaluations/360/{id}`.
3. Дэлгэрэнгүй: MultiSelect-ээр subject сонгож `addReviewSubjects` (tx: subjects + self assignment).
4. Subject карт дээр "Томилох/Засах" → ReviewerEditor; manager/report-д auto-suggest (`getReviewerSuggestions`: primary нэгжийн is_manager; өөрийн удирддаг нэгжийн primary гишүүд) → `setReviewers`.
5. "Мөчлөг эхлүүлэх" ConfirmDialog → `startReviewCycle` → status=active → бүх reviewer-т notify.
6. Үнэлэгч `/evaluations/360/my` (sidebar) → `/review/{assignmentId}` → оноо(1–5) + 2 текст → `submitReview` → /my руу.
7. Админ "Үр дүн" → `/result/{subjectId}` (график + хүснэгт + текст). 8. "Мөчлөг хаах" → санал өгөх түгжигдэнэ.

## 12. Хуудаснууд
| Route | Зорилго | Харагдах үүрэг | Орох зам |
|---|---|---|---|
| /evaluations/360 | Мөчлөгийн жагсаалт/үүсгэх | review:manage, :unit (page-д redirect /forbidden) | sidebar:131 |
| /evaluations/360/[id] | Subject/үнэлэгч удирдах, start/close | ижил | жагсаалтаас |
| /evaluations/360/my | Надад томилогдсон (зөвхөн active мөчлөг) | бүх нэвтэрсэн | sidebar:132 |
| /evaluations/360/review/[assignmentId] | Санал өгөх форм | reviewer өөрөө | /my |
| /evaluations/360/result/[subjectId] | Үр дүн | subject / scope менежер | ЗӨВХӨН cycle detail-ийн "Үр дүн" товч (`ReviewCycleDetailClient.tsx:253`) |
| /settings/competencies | Ур чадвар | review:manage | settings хуудас (`settings/page.tsx:30`) |

## 13. Бусад модультай хамаарал
`users`/`user_org_units`/`org_units` (primary/manager, scope), `employee_profiles` + `activeProfileFilter` (`@/lib/leave-guard`: чөлөө/архивын шүүлт), `notify`, `writeAuditLog`, RBAC. performance_evaluations/evaluations модуль, KPI, цолд ХОЛБООГҮЙ (schema comment :7-11). Anonymity зарчим surveys-тэй адил (schema:17-18). OKR-ын scope хэв маягийг хуулсан (`scope.ts:2`).

## 14. Хэрэгжилтийн байдал
Бүрэн ажиллах цөм (мөчлөг, томилгоо, санал өгөх, нэргүй тайлан). Дутуу: subject-ийн өөрийн үр дүнд UI-аас орох зам, closed/дуусах хугацааны автомат хаалт, хариулт цуглуулах явцын сануулга, PDF/экспорт, мөчлөг засах/устгах (title/огноо/minResponses засах action байхгүй; мөчлөг устгах байхгүй). Туршиж ажиллуулаагүй (зөвхөн код уншсан).

## 15. Анзаарсан асуудлууд
1. **Ноцтой — Тайланд бодит цагийн differencing задрал.** `getReviewResult` нь мөчлөг active/closed эсэхийг шалгахгүй (`review-report.ts:101-118`), reviewer хангалттай нийлмэгц (submitted ≥ minResponses) дундаж шууд харагдана; дараагийн үнэлэгч илгээх/засах бүрд дундаж өөрчлөгдөх тул subject/менежер дараалан харж нэг хүний оноог гаргаж авна (n=3→4: x4 = 4·avg4 − 3·avg3). Мөн `submitReview` active үед хязгааргүй засахыг зөвшөөрдөг (`review-take.ts:206`). Давтах: босго=3, peer 3 хүн; 3 илгээсний дараа дундаж тэмдэглэ → 4 дэх илгээсний дараа дахин үз. Зөвлөмж: үр дүнг зөвхөн `closed` болсны дараа үзүүлэх.
2. **Ноцтой (нэг талаас функц) — Subject өөрийн үр дүнд UI-аас хүрэх зам алга.** Үр дүнд хүргэх цорын ганц холбоос нь админы cycle detail (`ReviewCycleDetailClient.tsx:253`); `/my` хуудас/sidebar-д "Миний үр дүн" байхгүй (`MyReviewsClient.tsx`, `sidebar.tsx:131-132`). Мөн result хуудасны "back" нь `/evaluations/360` (`ReviewResultClient.tsx:49`) — энгийн ажилтанд /forbidden. `isSelfView` ба self-view хамгаалалтын код (`review-report.ts:203,244`) бодит хэрэглэгчид хүрэхгүй.
3. **Дунд — Менежерт reviewer-ийн нэр + илгээсэн эсэх харагдана.** `getReviewCycleById` reviewer_user_id, нэр, status буцаана (`review-cycles.ts:309-316,326-333`), UI жагсаана (`ReviewCycleDetailClient.tsx:291-295` нэр, :251 тоо). Нэр нууцалсан peer-ийн хувьд админ "хэн оноо өгсөн"-ийг харна; 1-ийн differencing-тэй хавсарвал (асуудал 1) тухайн хүний оноо ил болно. UI "нэр нууцаар" гэж амладаг (`ReviewFormClient.tsx:88`) — админ харна гэдгийг мэдэгдэх эсвэл status-ыг admin-д нуух.
4. **Дунд — manager бүлэг босгогүй.** Нэг manager бол түүний оноо шууд (`review-report.ts:204`; тайлбар :20 зориудаар). Гэхдээ `:unit`-ийн "manager" олон хүн байж болох ба босгогүй тул 1-2 хүний дундаж нэр заасан мэт; мөн textGate-д manager тоологдож, peer 1 + manager 1 + report 1 = 3 ≥ 3 болоход бүх peer/report текст (нуусан бүлгийн ч) нэгдсэн пулд ил гарна (`review-report.ts:160-161,277`). 1 peer + 1 report + 1 manager бол цөөн бүлгийн текст ялгагдахуйц.
5. **Дунд — peer 2 ба босго 3 зөрчил.** REVIEW_PEER_MIN=2 (`review360.ts:42`), харин minResponses default 3 тул 2 peer-тэй subject-д peer үр дүн ХЭЗЭЭ Ч харагдахгүй (hidden). Томилох үед сануулга/зөвлөмж алга; эхлүүлэхэд peer≥minResponses шалгалт алга (`review-cycles.ts:754-758`).
6. **Дунд — "Бусад дундаж" жингүй.** Бүх score нэг пулд (`review-report.ts:218-222`): 1 manager vs 5 peer → manager жин 1/6. Мөн бүлгийн дундажийг дахин дундажлахгүй тул бүлгийн гишүүн тооноос хамаарна. Бизнесийн тодорхойлолт байхгүй — "Шалгах боломжгүй" зорилготой эсэх.
7. **Дунд — `getReviewResult` хугацааны өмнө/draft үед ч нээлттэй**; мөн subject/scope эрхийг subject-ийн org-д л шалгаж (`:103`) super-admin-ийн org NULL тохиолдол шалгагдаагүй (Шалгах боломжгүй).
8. **Дунд — Race/транзакц.** `startReviewCycle`/`closeReviewCycle` UPDATE нь `status` нөхцөлгүй (`review-cycles.ts:760-763,818-821`): зэрэг дарахад давхар notify/audit. `setReviewers` уншилт+шалгалт tx-ээс гадуур (`:639-704`) → peer 5 хязгаар зэрэгцээ дуудлагаар давагдана. `createReviewCompetency` sortOrder=count (`review-competencies.ts:90-101`) устгалгүй ч reorder-ийн дараа давхцаж болно (max+1 биш). Нэг reviewer-ийн submit-ийн DELETE+INSERT tx-д ч мөчлөг close-той уралдах (статус tx-ээс өмнө уншигдсан `review-take.ts:204-207`).
9. **Дунд — Хугацаа автомат хаагдахгүй, мөчлөгийг засах/устгах/дахин нээх боломжгүй.** period_end зөвхөн харуулдаг. Алдаатай minResponses/огноотой active мөчлөгийг засах арга алга (`review-cycles.ts` update action байхгүй). minResponses мөчлөг active болсны дараа ч (хэрэв нэмбэл) өөрчлөгдвөл anonymity буурна — одоогоор засах байхгүй тул аюулгүй.
10. **Дунд — Эрх.** Ур чадвар CRUD зөвхөн `review:manage`; `:unit` менежер мөчлөг үүсгэж чадах ч ур чадвар байхгүй бол санал өгөх боломжгүй (submit: "Идэвхтэй ур чадвар алга" `review-take.ts:215`). `getActiveReviewCompetencies` эрх шалгахгүй (зөвхөн org) — бага. Reviewer-ийг `is_active` шалгахгүй submit-д (`review-take.ts:204`) — ажлаас гарсан хэрэглэгчийн сесс шууд хаагдана гэж найдвал OK (Шалгах боломжгүй).
11. **Дунд — Ур чадвар идэвхгүй болгох/шинээр нэмэх мөчлөг дунд.** Идэвхтэй мөчлөгийн явцад ур чадвар нэмбэл өмнө илгээсэн reviewer-үүд "submitted" ч шинэ ур чадварт оноогүй → тайланд тэр ур чадвар зарим reviewer-ийн л оноотой, босго тоо (submitted assignment) хуурамч болно (`review-report.ts:157-158` assignment-ээр, оноогоор биш). Ур чадварыг мөчлөгт "хөлдөөх" snapshot алга.
12. **Бага — Float/дугуйрал.** Оноо нь int, дундаж JS float + 1 орон (`review-report.ts:77`); UI `toFixed(1)` — `gap` нь дугуйрсан утгуудын зөрүү биш (othersAvg, self аль хэдийн дугуйрсан) → ±0.1 алдаа. Хаана ч хадгалахгүй тул бага.
13. **Бага — validation.** `submitReview` алдаа "Оролт буруу." (fieldErrors-гүй, `review-take.ts:202`); `setReviewers`/`addReviewSubjects` userIds uuid zod-гүй (буруу утга → generic catch). `periodEnd >= periodStart` string харьцуулалт (формат шалгахгүй `review-cycles.ts:72-80`). Мөчлөгийн schema нь `@/lib/validators/review`-д биш action-д inline, мөн `@/lib/validators/messages`-ийг ашиглаагүй (конвенцийн зөрчил). Алдааны бүх catch нь AuthError-ийг зөвхөн зарим газар ялгана (getReview*-д FORBIDDEN-ыг generic болгож буцаана, `:268-270`).
14. **Бага — Шууд өнгө.** `ReviewResultClient.tsx:17-22` (#6366f1 г.м. hex), `ReviewGroupedBarChart.tsx:26-31` (#334155, #e2e8f0, #1e293b, #fff…), `bg-green-100 text-green-700 dark:…` (STATUS_STYLE, зөвшөөрөгдсөн palette). Хоёр график тайлбар "CSS var найдваргүй" гэж зориуд (`:19`). Конвенц: hex хориотой биш "arbitrary value" гэхдээ токен ашиглах нь зорилго.
15. **Бага — `🔒` emoji UI-д (`ReviewResultClient.tsx:161-162`)**, a11y-д текст хувилбаргүй.
16. **Бага — UI дахь текст**: бүх текст Монгол; "Scope доторх идэвхтэй ажилтан сонгоно уу." (`review-cycles.ts:430`) англи үгтэй.
17. **Бага — Жагсаалтад `:unit` менежер өөрийн үүсгэсэн мөчлөгт scope subject 0 бол тоо 0 (`review-cycles.ts:240`)** — зориуд (count leak сэргийлэлт).
18. **Мэдээлэл — RLS байхгүй** (CLAUDE.md "actual state"); бүх query-д organization_id гараар шүүгдсэн (дээрх хүснэгтээр шалгав: review-take `getReviewForm` comps/answers :147,155,159 org шүүлттэй). Org шүүлт дутуу query олдсонгүй, зөвхөн `toggleReviewCompetencyActive` UPDATE-ийн WHERE-д org байхгүй (өмнө нь шалгаж байгаа тул бага).

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/evaluations/360/[id]/_components/ReviewCycleDetailClient.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/[id]/page.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/_components/ReviewCyclesClient.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/my/_components/MyReviewsClient.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/my/page.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/page.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/result/[subjectId]/_components/ReviewGroupedBarChart.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/result/[subjectId]/_components/ReviewResultClient.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/result/[subjectId]/page.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/review/[assignmentId]/_components/ReviewFormClient.tsx
- [x] src/app/(app)/(guarded)/evaluations/360/review/[assignmentId]/page.tsx
- [x] src/app/(app)/(guarded)/settings/competencies/_components/CompetenciesClient.tsx
- [x] src/app/(app)/(guarded)/settings/competencies/page.tsx
- [x] src/db/schema/review360.ts
- [x] src/lib/review/scope.ts
- [x] src/lib/validators/review.ts
- [x] src/server/actions/review-competencies.ts
- [x] src/server/actions/review-cycles.ts
- [x] src/server/actions/review-report.ts
- [x] src/server/actions/review-take.ts
