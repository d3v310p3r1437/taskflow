# Модуль: evaluations (Гүйцэтгэлийн үнэлгээ)

> Уншлагын огноо: 2026-11-04. Код өөрчлөөгүй. Мөрийн дугаар нь уншсан үеийн төлөвөөр.
> Товчлол: `PE` = `src/server/actions/performance-evaluations.ts`, `EV` = `src/app/(app)/(guarded)/evaluations`.

## 1. Зорилго
Удирдлага (`evaluation:manage` / `:unit`) ажилтанд тодорхой мөчлөгөөр (сар/улирал/хагас жил/жил/тодорхой хугацаа) гүйцэтгэлийн үнэлгээ эхлүүлж, ажилтан өөрийгөө 0–100 оноогоор үнэлж, удирдлага эцсийн 0–100 оноо өгдөг. Үнэлгээний хуудсанд даалгавар, хурлын үүрэг, хуваарь, үйлчилгээний хүсэлт, тест, KPI, OKR-ийн автомат **лавлагаа** харагдах боловч эцсийн оноонд автоматаар нөлөөлөхгүй (`EV/[id]/_components/EvaluationReferenceCards.tsx:45-47`). Мөн байгууллага/нэгжийн дашбоард ба ажилтны өөрийн түүх байна.

## 2. Үйлдлүүд
- Удирдлага: үнэлгээ эхлүүлэх (ажилтан + мөчлөг сонгох), жагсаалт харах, дэлгэрэнгүй/лавлагаа харах, эцсийн оноо өгөх/дахин засах, дашбоард харах.
- Ажилтан: өөрийн үнэлгээний дэлгэрэнгүй харах, өөрийн оноо+тайлбар илгээх/засах (`completed` болохоос өмнө), өөрийн түүх + чиг хандлага харах (`/my-evaluations`).
- Устгах/цуцлах үйлдэл **байхгүй** (PE-д delete/cancel action алга).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| R1 | Оноо нь бүхэл тоо 0–100 (self ба final хоёуланд), тайлбар ≤1000 тэмдэгт, заавал биш | `src/lib/validators/performance-evaluations.ts:21-30` |
| R2 | Мөчлөгийн төрөл: month/quarter/half_year/year/custom | `src/db/schema/performance-evaluations.ts:8` |
| R3 | Огноо `yyyy-MM-dd` regex; `periodStart <= periodEnd` | `src/lib/validators/performance-evaluations.ts:5,14-17` |
| R4 | Мөчлөгийн огноог client талд тооцно: жил=01-01..12-31, хагас жил H1=01-01..06-30 / H2=07-01..12-31, улирал=(q-1)*3+1 сараас, сар — сүүлийн өдөр `new Date(y, m, 0).getDate()` | `src/lib/utils/period.ts:20-54` |
| R5 | Сервер periodType ба огнооны нийцлийг шалгахгүй (client-ийн тооцсон огноог итгэнэ) | `PE:295-336` |
| R6 | Нэг ажилтан нэг (start,end) хугацаанд нэг л үнэлгээ — `UNIQUE(organization_id, employee_id, period_start, period_end)`; insert `onConflictDoNothing` → давхардвал алдааны мессеж | schema `:54`, `PE:326-345` |
| R7 | Давхцсан (жишээ: 7-р сар ба 3-р улирал) хугацаанууд зөвшөөрөгдөнө — зөвхөн яг ижил огноог хориглоно | schema `:54` |
| R8 | Эхлүүлэх ажилтан тухайн org-ийн `employee_profiles`-д байх (org шүүлт). Жагсаалтад зөвхөн `profileStatus='active'` гарна, харин `initiateEvaluation` сервер active эсэхийг шалгахгүй | `PE:253-254` vs `PE:297-307` |
| R9 | Unit scope: `evaluation:manage`-гүй, `evaluation:manage:unit`-тэй бол scoped. Scope = `getUnitScopeIds` (хэрэглэгчийн бүх `user_org_units` + удам нэгжүүд); ажилтан нь **primary** нэгжээрээ scope-д орох ёстой | `PE:137-162`, `src/lib/rbac/index.ts:175-` |
| R10 | Өөрийн үнэлгээ: зөвхөн тухайн ажилтан (`employeeProfiles.userId === session.user.id`) | `PE:598-600` |
| R11 | Өөрийн үнэлгээг `completed` болтол хэдэн ч удаа засна; `initiated→self_evaluated`, `self_evaluated` хэвээр | `PE:601-606` |
| R12 | Эцсийн үнэлгээ: удирдлага өөрийн үнэлгээг эцэслэж болохгүй | `PE:701-704` |
| R13 | Эцсийн үнэлгээ ямар ч төлөвөөс (`initiated` ч гэсэн — өөрийн үнэлгээ хүлээхгүй) `completed` болгоно; `completed`-г дахин засаж болно (`wasCompleted`) | `PE:714-729` |
| R14 | Дашбоард оноо: `ROUND(AVG(final_score),1)` зөвхөн `completed`; self AVG `self_score IS NOT NULL`; зөрүү = AVG(self − final) хоёулаа байгаа completed дээр | `PE:831-844` |
| R15 | Тархалтын bucket: 0–59, 60–69, 70–79, 80–89, 90–100 | `PE:42-48`, `PE:898-903` |
| R16 | Ажилтнуудын эрэмбэ: AVG(final) DESC; эхний 5 = "Шилдэг", үлдсэн **бүгд** = "Анхаарал шаардсан" | `PE:876-895`, `EV/dashboard/_components/EvalPerformerTable.tsx:49-50` |
| R17 | Зөрүүний тайлбар: gap > 3 "өндрөөр үнэлдэг", < −3 "доогуур", эс бөгөөс "нийцтэй" | `EvalMetricCards.tsx:38-54`, `my-evaluations/page.tsx:111-117` |
| R18 | "Миний түүх" дундаж: client талд `Math.round(avg*10)/10` | `my-evaluations/page.tsx:34-55` |
| R19 | Оноо → шошго/өнгө: дэлгэрэнгүй хуудас 90/70/50 босго ("Маш сайн/Сайн/Дундаж/Хангалтгүй"); ScoreBar 90/70/50; performer/түүх 90/80/70/60 — DB-ийн grade_scale ашиглагдахгүй | `EV/[id]/page.tsx:150-158`, `FinalEvaluationPanel.tsx:223-238`, `EvalPerformerTable.tsx:4-10`, `my-evaluations/page.tsx:17-23` |
| R20 | Лавлагаа: `src/lib/kpi/metrics.ts`-ийн нэг эх сурвалжтай тооцоо (task/meeting/schedule/SR/quiz) + `computeUserKpi` + OKR (оноонд нөлөөлөхгүй) | `PE:164-222` |
| R21 | Сонгох жил: одоогийн жил ±1 (client-ийн цагаар) | `InitiateEvaluationDialog.tsx:62-63` |
| R22 | `evaluation-config` validator (жингийн нийлбэр, grade overlap/gap шалгалт) файл байгаа ч **ямар ч газар import хийгдээгүй**; холбогдох `evaluation_criteria`/`grade_scale` хүснэгт одоогийн `src/db/schema`-д алга (зөвхөн хуучирсан migration 0010-д) | `src/lib/validators/evaluation-config.ts:1-78`; grep үр дүн |

Транзакц: бүх mutation нэг UPDATE/INSERT тул `db.transaction` ашиглаагүй; notify/audit fire-and-forget.

## 4. Төлөвийн шилжилт
| Төлөв → | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (шинэ) → `initiated` | `evaluation:manage`/`:unit` | ажилтан org-д, scope-д; давхардалгүй | `PE:326-338` |
| `initiated` → `self_evaluated` | тухайн ажилтан | status ≠ completed | `PE:602-616` |
| `self_evaluated` → `self_evaluated` | тухайн ажилтан | дахин засах | `PE:606` |
| `initiated` / `self_evaluated` → `completed` | manage эрхтэй, өөр хүн | scope-д | `PE:716-729` |
| `completed` → `completed` | manage эрхтэй | дахин засах | `PE:714` |
Буцаах (`completed`→ өмнөх) эсвэл цуцлах төлөв байхгүй. UPDATE-үүд одоогийн төлөвийг WHERE-д шалгадаггүй (race, §15).

## 5. Файлууд
- **routes**: `EV/page.tsx`, `EV/[id]/page.tsx`, `EV/dashboard/page.tsx`, `src/app/(app)/(guarded)/my-evaluations/page.tsx`
- **components**: `EV/[id]/_components/{EvaluationReferenceCards,FinalEvaluationPanel,SelfEvaluationPanel}.tsx`, `EV/_components/{EmployeeCombobox,InitiateEvaluationDialog}.tsx`, `EV/dashboard/_components/{EvalMetricCards,EvalPerformerTable,EvalScoreDistChart,EvalTrendChart}.tsx`, `my-evaluations/_components/MyEvalTrendChart.tsx`
- **actions**: `src/server/actions/performance-evaluations.ts`
- **validators**: `src/lib/validators/performance-evaluations.ts`, `src/lib/validators/evaluation-config.ts` (ашиглагдаагүй)
- **schema**: `src/db/schema/performance-evaluations.ts`
- **lib**: `src/lib/utils/period.ts`
- Холбогдох гадаад файл: `src/lib/rbac/index.ts`, `src/lib/kpi/metrics.ts`, `src/lib/kpi/compute.ts`, `src/lib/okr/eval-refs.ts`, `src/lib/notify.ts`, `src/lib/audit.ts`, `src/components/layout/sidebar.tsx`, `scripts/seed.ts`, `src/lib/default-roles.ts`, `src/db/index.ts`

## 6. Өгөгдлийн хүснэгтүүд
**performance_evaluations** (`schema:26-56`)
- `organization_id` ✔ (FK organizations, CASCADE)
- `employee_id` FK → `employee_profiles` CASCADE
- `period_type` varchar(20) (enum DB-д хязгаарлагдаагүй), `period_start`/`period_end` date
- `status` varchar(20) default `initiated` (DB CHECK алга)
- `self_score` int, `self_comment`, `self_evaluated_at` tz; `final_score` int, `final_comment`, `evaluated_by` FK users SET NULL, `evaluated_at` tz
- `initiated_by` FK users **RESTRICT** (эхлүүлсэн хэрэглэгчийг устгах боломжгүй болгоно)
- UNIQUE `uq_perf_eval(organization_id, employee_id, period_start, period_end)`
- DB түвшний оноо 0–100 CHECK алга (зөвхөн Zod).

## 7. Server action
| Action | Зорилго | Эрх | Org шүүлт | Tx | Revalidate |
|---|---|---|---|---|---|
| `getActiveEmployeesForEval` `PE:226` | Сонгох ажилтны жагсаалт (active, scope) | `requireAnyPermission(EVAL_PERMS)` | ✔ `:253` | – | – |
| `initiateEvaluation` `PE:271` | Үнэлгээ үүсгэх | `requireAnyPermission` + scope `:309-324` | ✔ `:303`, insert orgId session-оос | – (нэг insert) | `/evaluations` |
| `getEvaluations` `PE:379` | Жагсаалт | `requireAnyPermission` + scope | ✔ `:414` | – | – |
| `getEvaluationById` `PE:441` | Дэлгэрэнгүй + лавлагаа | session; manage эрх эсвэл тухайн ажилтан; scoped бол scope (`:497-508`) | ✔ `:487` | – | – |
| `submitSelfEvaluation` `PE:558` | Өөрийн үнэлгээ | session + ажилтан өөрөө | ✔ `:592,619` | – | `/evaluations`, `/evaluations/[id]` |
| `finalizeEvaluation` `PE:660` | Эцсийн үнэлгээ | `requireAnyPermission` + өөрийгөө биш + scope | ✔ `:693,728` | – | дээрхтэй адил |
| `getEvaluationDashboard` `PE:798` | Дашбоард статистик | `requireAnyPermission` + scope | ✔ `:826` | – | – |
| `getMyEvaluationHistory` `PE:960` | Өөрийн түүх | session | ✔ `:988` | – | – |
API route байхгүй. Validation → authorize дараалал `initiateEvaluation`/`finalizeEvaluation`-д эрх эхэлж шалгагдана (`PE:275` дараа нь `:287`) — конвенцийн дарааллаас ялимгүй өөр, аюулгүй байдалд нөлөөгүй.

## 8. Background / lazy check
Байхгүй. Лавлагаа нь хуудас нээх бүрт тооцогдоно (`PE:510-516`), кэшгүй.

## 9. Мэдэгдэл
| Хэзээ | Хэнд | Байршил |
|---|---|---|
| Үнэлгээ эхэлсэн | ажилтан | `PE:348-357` (`evaluation_initiated`) |
| Өөрийн үнэлгээ илгээсэн/зассан (засах бүрт) | **эхлүүлсэн хүн** (`initiatedBy`) — одоогийн удирдлага биш | `PE:623-632` |
| Эцсийн үнэлгээ өгсөн/шинэчилсэн | ажилтан | `PE:732-743` |
Бүгд `void notify(...)`, actor нэртэй. Audit log: `evaluation.initiated / self_evaluated / finalized` (`PE:358,633,744`).

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR | нэгжийн удирдлага (`evaluation:manage:unit` гараар олгосон) | энгийн ажилтан |
|---|---|---|---|---|---|
| Цэс "Гүйцэтгэлийн үнэлгээ"/"Үнэлгээний тайлан" | ✔ | ✔ (seed) / ✘ шинэ org (§15 C3) | ✘ | ✔ | ✘ |
| Эхлүүлэх / жагсаалт / дашбоард | ✔ бүх org-ийн session org | ✔ | ✘ | ✔ нэгж+удам, primary нэгжээр | ✘ |
| Эцсийн үнэлгээ | ✔ (өөрийнхөөс бусад) | ✔ | ✘ | ✔ scope-д | ✘ |
| Өөрийн үнэлгээ | өөрийнх бол | өөрийнх бол | өөрийнх бол | өөрийнх бол | ✔ өөрийнх |
| `/my-evaluations` | ✔ | ✔ | ✔ | ✔ | ✔ (цэс эрхгүй, `sidebar.tsx:133`) |
Эх сурвалж: `scripts/seed.ts:125-126,259`, `src/lib/default-roles.ts:6-29`, `sidebar.tsx:129-133`. HR role-д `evaluation:*` байхгүй (`seed.ts` hrKeys).

## 11. Хэрэглэгчийн урсгалууд
1. **Эхлүүлэх**: `/evaluations` → "Үнэлгээ эхлүүлэх" (`InitiateEvaluationDialog.tsx:132`) → ажилтан (Combobox) + мөчлөг → client `computePeriodDates` → `initiateEvaluation` → эрх/scope → Zod → ажилтан org-д эсэх → INSERT onConflictDoNothing → notify+audit → revalidate → `/evaluations/{id}` руу push.
2. **Өөрийн үнэлгээ**: мэдэгдэл/`/my-evaluations` → `/evaluations/{id}` → `SelfEvaluationPanel` → `submitSelfEvaluation` → Zod → ажилтан мөн эсэх → completed биш → UPDATE → initiatedBy-д notify → refresh.
3. **Эцсийн үнэлгээ**: `/evaluations/{id}` (manage, өөр хүн) → `FinalEvaluationPanel` (өөрийн үнэлгээ read-only харагдана) → `finalizeEvaluation` → эрх → Zod → өөрийгөө биш → scope → UPDATE completed → ажилтанд notify → refresh.
4. **Дашбоард**: `/evaluations/dashboard` → `getEvaluationDashboard`; алдаа бүр (DB алдаа ч) `/forbidden` руу (`EV/dashboard/page.tsx:11`).

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Хэн | Орох зам |
|---|---|---|---|---|---|
| `/evaluations` | Жагсаалт | ажилтан, мөчлөг, төлөв, эхлүүлсэн | Эхлүүлэх | manage(:unit). Бусдад хоосон "Танд хамаарах үнэлгээ байхгүй" (FORBIDDEN-г залгиж хоосон харуулна, `EV/page.tsx:31`) | sidebar |
| `/evaluations/[id]` | Дэлгэрэнгүй | header, эцсийн оноо+шошго, 7 лавлагаа карт, self/final панел | self эсвэл final | manage(scope) эсвэл ажилтан; бусдад `notFound()` | жагсаалт, мэдэгдэл, түүх |
| `/evaluations/dashboard` | Статистик | 6 карт, trend line, тархалт bar, шилдэг/анхаарал | – | manage(:unit) | sidebar |
| `/my-evaluations` | Өөрийн түүх | хураангуй карт, trend, жагсаалт | дэлгэрэнгүй рүү | бүх нэвтэрсэн | sidebar "Миний үнэлгээ" |

## 13. Бусад модультай хамаарал
- HR (`employee_profiles`) — үнэлгээний субъект; профайл устгавал үнэлгээ CASCADE устна.
- KPI (`src/lib/kpi/metrics.ts`, `compute.ts`) — лавлагаа; tasks, meetings, schedule, service requests, quiz (mode=standard) модулиудын өгөгдлийг уншина.
- OKR (`src/lib/okr/eval-refs.ts`) — зөвхөн контекст.
- 360° review — тусдаа модуль (`/evaluations/360`), өгөгдөл холбогдоогүй.
- RBAC unit scope (`getUnitScopeIds`).

## 14. Хэрэгжилтийн байдал
- Эхлүүлэх / өөрийн үнэлгээ / эцсийн үнэлгээ / дашбоард / түүх — **бүрэн** (кодоор).
- Цуцлах/устгах, буцаан нээх — **орхисон**.
- CLAUDE.md-д заасан `evaluation_criteria` (70/30 жин), `grade_scale` (A–F), `/settings/evaluation` — **хэрэгжээгүй/ажиллахгүй**: schema-д хүснэгт алга, `settings/` дотор `evaluation` хавтас алга, validator ашиглагдаагүй (R22). Эцсийн оноо нь гар оруулга; жинтэй нийлмэл оноо тооцоо байхгүй.
- CLAUDE.md-ийн `evaluations(target_type, ...)` хүснэгт энэ модульд ашиглагдахгүй — бодит хүснэгт `performance_evaluations`.

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Байршил | Асуудал | Давтах зам |
|---|---|---|---|---|
| C1 | **Дунд** | `PE:576-620` vs `PE:679-729` | Race: ажилтан `initiated` төлөвийг уншсаны дараа удирдлага `completed` болговол ажилтны UPDATE `status='self_evaluated'` гэж дарж бичнэ (WHERE-д status шалгалт алга). Эцсийн оноо үлдэх ч төлөв буцаж, ажилтан дахин засах боломжтой болно, дашбоард `pending`-д тооцно. Мөн хоёр удирдлага зэрэг finalize хийвэл сүүлчийнх нь ялна (lost update) | Хоёр tab-аар нэгэн зэрэг илгээх |
| C2 | **Дунд** | R19, R15, R22 | Оноо→грейд босго 3 өөр газар өөр (90/70/50 vs 90/80/70/60 vs bucket), байгууллагын тохируулдаг grade_scale (CLAUDE.md A:90.. F:0-59) огт ашиглагдахгүй, хүснэгт ч байхгүй. "Сайн" гэх шошго 70–89-ийг хамардаг нь bucket-тай зөрнө | 75 оноо: дэлгэрэнгүйд "Сайн", performer-т amber |
| C3 | **Дунд** | `src/lib/default-roles.ts:6-29` vs `scripts/seed.ts:259` | Шинэ байгууллага үүсгэхэд org-admin role-д `evaluation:manage` олгогдохгүй (seed-ийн org-admin-д байгаа) → шинэ org-ийн админ модулийг цэсэнд харахгүй | Шинэ org үүсгээд admin-аар нэвтрэх |
| C4 | **Дунд** | `PE:837-839,851-852,881` + `src/db/index.ts:1` | `ROUND(AVG(int),1)` нь `numeric` → postgres-js string буцаана; `sql<number>` гэж төрөлжүүлсэн ч runtime-д string. `performers`-д `Number()` хийсэн, бусад (`avgFinalScore`, `avgSelfScore`, `scoreDelta`, trend) хөрвүүлээгүй — chart/харьцуулалт string-ээр ажиллана. Recharts дээрх нөлөө: Шалгах боломжгүй (runtime) | Дашбоард нээж утгын төрлийг шалгах |
| C5 | Дунд | `PE:714-729`, R13 | Эцсийн үнэлгээ өөрийн үнэлгээг хүлээхгүй — `initiated`-аас шууд `completed` болж ажилтан өөрийгөө үнэлэх боломжгүй болно. Бизнесийн хувьд санаатай эсэх тодорхойгүй; UI сануулга алга | Эхлүүлээд шууд эцэслэх |
| C6 | Дунд | `PE:144-162`, `rbac/index.ts:175-` | Unit scope нь удирдах албан тушаал (`is_manager`) биш, хэрэглэгчийн БҮХ нэгжийн гишүүнчлэлээр тодорхойлогддог → `:unit` эрхтэй энгийн гишүүн өөрийн хамт ажиллагсдыг (дээд албан тушаалтныг ч) эцэслэн үнэлж чадна. Мөн ажилтны зөвхөн primary нэгжийг харгалзана | `:unit` эрхтэй хүнд peer-ийн үнэлгээ |
| C7 | Бага | `PE:297-307` | `initiateEvaluation` ажилтны `profileStatus`-ийг шалгахгүй — ажлаас гарсан ажилтанд API-аар үнэлгээ үүсгэж болно | Шууд action дуудах |
| C8 | Бага | `PE:295`, R5 | periodType ба огнооны нийцлийг сервер шалгахгүй → `month` төрөлтэй гэхдээ 3 сарын хугацаа; label буруу | Шууд action дуудах |
| C9 | Бага | `EvalPerformerTable.tsx:49-50` | "Анхаарал шаардсан" = 6-р байрнаас доош БҮГД (95 оноотой ч орно); доод 5 биш | 10 ажилтантай дашбоард |
| C10 | Бага | `PE:857-862` | Trend нь (type,start,end)-ээр бүлэглэнэ → сар, улирал, custom мөчлөгүүд нэг шугаманд холилдоно | Холимог мөчлөг |
| C11 | Бага | PE (delete action алга) | Буруу эхлүүлсэн үнэлгээг устгах/цуцлах боломжгүй, UNIQUE-гаас болж зөв хугацаагаар дахин үүсгэхэд саадгүй ч жагсаалтад хог үлдэнэ | – |
| C12 | Бага | `EV/page.tsx:26-32`, `EV/dashboard/page.tsx:11` | Жагсаалтад алдааг хоосон жагсаалт болгон залгина; дашбоард DB алдааг ч `/forbidden` болгоно. `catch` блокууд алдааг log хийхгүй (`PE:266,371,...`) | DB тасалдал |
| C13 | Бага | `PE:623-632` | Өөрийн үнэлгээг засах бүрт `initiatedBy`-д дахин мэдэгдэл; эхлүүлсэн хүн ажлаас гарсан/өөр бол одоогийн удирдлага мэдэхгүй | – |
| C14 | Бага | `EvalScoreDistChart.tsx:19,41-46`, `EvalTrendChart.tsx:38-42,77-89`, `MyEvalTrendChart.tsx:44-48,83-94` | Hex өнгө (`#ef4444`, `#ffffff`, `#6366f1` …) шууд бичсэн (isDark салаалалтай ч token биш); `EvaluationReferenceCards` болон бусад нь palette класс (зөвшөөрөгдсөн) | – |
| C15 | Бага | `EvaluationReferenceCards.tsx:127` | "(sparse)" гэх англи үг UI текстэд | – |
| C16 | Бага | schema `:34-43` | DB түвшинд status/period_type enum CHECK, оноо 0–100 CHECK алга (зөвхөн Zod) | – |
| C17 | Бага | `InitiateEvaluationDialog.tsx:62` | Жил/он client-ийн `new Date()`-ээр; модулийн түвшинд тооцоо `yyyy-MM-dd` string тул UTC+8 шилжилтийн эрсдэл бага | – |
0-д хуваах: `EvalMetricCards.tsx:57-60`, `my-evaluations/page.tsx:34-55` хамгаалалттай. Float оноо: оноо int, дундаж 1 оронтой бөөрөнхийлөлт — асуудалгүй.

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/evaluations/[id]/_components/EvaluationReferenceCards.tsx
- [x] src/app/(app)/(guarded)/evaluations/[id]/_components/FinalEvaluationPanel.tsx
- [x] src/app/(app)/(guarded)/evaluations/[id]/_components/SelfEvaluationPanel.tsx
- [x] src/app/(app)/(guarded)/evaluations/[id]/page.tsx
- [x] src/app/(app)/(guarded)/evaluations/_components/EmployeeCombobox.tsx
- [x] src/app/(app)/(guarded)/evaluations/_components/InitiateEvaluationDialog.tsx
- [x] src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalMetricCards.tsx
- [x] src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalPerformerTable.tsx
- [x] src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalScoreDistChart.tsx
- [x] src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalTrendChart.tsx
- [x] src/app/(app)/(guarded)/evaluations/dashboard/page.tsx
- [x] src/app/(app)/(guarded)/evaluations/page.tsx
- [x] src/app/(app)/(guarded)/my-evaluations/_components/MyEvalTrendChart.tsx
- [x] src/app/(app)/(guarded)/my-evaluations/page.tsx
- [x] src/db/schema/performance-evaluations.ts
- [x] src/lib/utils/period.ts
- [x] src/lib/validators/evaluation-config.ts
- [x] src/lib/validators/performance-evaluations.ts
- [x] src/server/actions/performance-evaluations.ts
