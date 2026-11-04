# Модуль: okr (Зорилго ба гол үр дүн)

Холбогдох гадаад файл: `src/lib/rbac/index.ts` (getUnitScopeIds:175), `scripts/seed.ts:145-146,271`, `src/components/layout/sidebar.tsx:176-181,245`, `src/server/actions/performance-evaluations.ts:18,182` (eval-refs хэрэглэгч). Уншаагүй (дурдсан): `src/lib/kpi/metric-defs.ts`, `src/lib/kpi/metrics.ts` (`buildUsersMetricResolver`) — авто KR-ийн метрикийн тооцооны зөв байдал "Шалгах боломжгүй".

## 1. Зорилго
Байгууллага → нэгж → ажилтан гэсэн 3 түвшний зорилгын шатлал (Objective), тус бүрд хэмжигдэх гол үр дүн (Key Result), ахицын шинэчлэл (check-in)-ийг мөчлөгөөр (улирал/жил) удирдана. Зорилгыг дээд түвшний зорилготой холбож (align) мод үүсгэж, ахицыг KR-ийн утгаас хувиар тооцож нэгтгэн тайлагнана. Ил тод: бүх ажилтан бүх OKR-ийг харна (`okr.ts:9-10` schema). OKR ахиц нь гүйцэтгэлийн үнэлгээний оноонд нөлөөлөхгүй, зөвхөн контекст (`eval-refs.ts:4-8`).

## 2. Үйлдлүүд
- Бүх ажилтан: мод харах, "Миний OKR" (өөрийн зорилго + нэгж + байгууллагын контекст), өөрийн (level=user) зорилго/KR үүсгэх-засах-цуцлах-устгах, ахиц шинэчлэх, check-in түүх харах, (өөрийн хамрах хүрээний) тайлан.
- okr:manage (org-admin): мөчлөг үүсгэх/идэвхжүүлэх/хаах, org/unit зорилго, бүх нэгжийн зорилго удирдах, байгууллага даяарх тайлан.
- okr:manage:unit: зөвхөн өөрийн нэгж + удам нэгжийн unit-level зорилго.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 3.1 | Түвшин: org(0) < unit(1) < user(2); parent-ийн rank child-аас БАГА байх ёстой | `okr.ts(schema):36`, `okr.ts(action):534-536` |
| 3.2 | Мөчлөг: title ≤255, periodType quarter/year, огноо `^\d{4}-\d{2}-\d{2}$`, `periodStart <= periodEnd` | `validators/okr.ts:8-22` |
| 3.3 | Зорилго: title 1–500, description ≤2000, sortOrder int ≥0; unit түвшинд ownerUnitId заавал | `validators/okr.ts:26-47` |
| 3.4 | user түвшин: owner = session user (өөрийн л); unit: hasManage эсвэл unitScope-д; org: зөвхөн hasManage | `okr.ts:584-601` |
| 3.5 | Нэгж энэ org-ийнх эсэхийг шалгана | `okr.ts:591-596` |
| 3.6 | Align: parent ижил org+мөчлөг, өөртэй нь биш, түвшин зөв, цикл (ancestor chain) шалгана | `okr.ts:517-556` |
| 3.7 | Closed мөчлөгт зорилго/KR үүсгэх, засах, төлөв, холбох, устгах, check-in БҮГД хориг | `okr.ts:578,636,665,699,730,766,891,935,983,1026` |
| 3.8 | Засах эрх: user-level → owner л (org-admin ч БИШ); unit-level → hasManage эсвэл unitScope; org → hasManage | `okr.ts:121-132` |
| 3.9 | KR%: `(current−start)/(target−start)×100`, 0–100 clamp, `Math.round`; target==start эсвэл non-finite → null; binary: current>=target && target>start → 100 иначе 0 | `lib/okr/progress.ts:19-39` |
| 3.10 | Зорилгын ахиц = өөрийн KR-ийн (null-гүй) энгийн дундаж, int-д дугуйруулна; KR-гүй бол cancelled биш дэд зорилгуудын дундаж (рекурс) | `progress.ts:42-62` |
| 3.11 | KR validation: start≠target (binary-с бусад); авто бол хүчинтэй autoMetric | `validators/okr.ts:70-78` |
| 3.12 | binary: start=0,target=1,current 0/1 болгож жигдэлнэ; авто: unit метрикээс, currentValue хадгалахгүй (start-аар placeholder) | `okr.ts:835-863,990` |
| 3.13 | Авто KR: утга нь мөчлөгийн хугацаанд KPI метрикээс бодит цагт тооцогдоно; unit/org түвшинд члены: идэвхтэй ажилтнууд (profile_status=active), нэгж = primary нэгж ∈ нэгж+удам; percent→дундаж (1 орон), count→нийлбэр; утгагүй→null ("—") | `auto-progress.ts:43-189` |
| 3.14 | Авто KR-ийн ахицыг гараар шинэчлэхийг сервер татгалзана | `okr.ts:985-987` |
| 3.15 | gar→gar засахад currentValue өгөөгүй бол хуучин утга хэвээр (history тасрахгүй), бусад үед v.currentValue-аар дарж бичнэ | `okr.ts:941-948` |
| 3.16 | Check-in: KR.currentValue шинэчлэх + okr_checkins INSERT нэг транзакцад | `okr.ts:992-1000` |
| 3.17 | Зорилго устгах: дэд зорилготой бол хориг; check-in түүхтэй бол хориг (зөвхөн цуцлах); бусад үед HARD delete (KR cascade) | `okr.ts:769-788` |
| 3.18 | Тайлан: cancelled-гүй зорилгууд; totalObjectives=active.length; avg=ахицтай зорилгуудын дундаж; riskyCount = status active ∧ progress<40; distribution 0–25/26–50/51–75/76–100 | `okr.ts:1046,1131-1183` |
| 3.19 | Тайлангийн хамрах хүрээ: org = super-admin/hr:read/okr:manage; unit = okr:manage:unit (нэгж+удам нэгжийн unit зорилго + primary нэгж нь scope-д байгаа ажилтны зорилго); self = өөрийн | `okr.ts:1072-1128` |
| 3.20 | /okr/my: нэгжийн секц = миний PRIMARY нэгжийн unit зорилго (children хасна); org секц canManage=false | `okr.ts:362-394` |
| 3.21 | Eval контекст: ажилтны level=user зорилгууд (үнэлгээний хугацаатай давхцах мөчлөгүүдээс), cancelled-гүй дундаж ахиц; оноонд ОРОХГҮЙ | `eval-refs.ts:50-157` |

## 4. Төлөвийн шилжилт
Мөчлөг (`okr_cycles.status`): `draft → active → closed` UI-аар (`OkrCycleManager.tsx:38-53`). Сервер талд ХЯЗГААРЛАЛТГҮЙ: `setCycleStatus` нь одоогийн төлөв шалгахгүй, дурын төлөвийг (closed→active, draft→closed) тавина (`okr.ts:482-507`) — 15.2.
Зорилго (`okr_objectives.status`): active ⇄ achieved ⇄ cancelled — `setObjectiveStatus` дурын шилжилт (`okr.ts:688-719`); UI: active→achieved (Биелсэн), non-active→active (Сэргээх), cancelled-д зөвхөн Цуцлах товч (түүхтэй үед) (`OkrTreeView.tsx:272-284`). Хэн: canManageObjective. Цуцлахад cascade-аар дэд зорилго/KR хөндөгдөхгүй.

## 5. Файлууд
- Routes: `src/app/(app)/(guarded)/okr/page.tsx`, `my/page.tsx`, `manage/page.tsx`, `report/page.tsx`
- Components: `okr/_components/CycleSelect.tsx`, `OkrCycleManager.tsx`, `OkrDialogs.tsx`, `OkrTreeView.tsx`, `okr-ui.tsx`, `okr/report/_components/OkrReportClient.tsx`
- Actions: `src/server/actions/okr.ts`
- Validators: `src/lib/validators/okr.ts`
- Schema: `src/db/schema/okr.ts`
- Lib: `src/lib/okr/progress.ts`, `auto-progress.ts`, `eval-refs.ts`
- Бусад: `src/lib/kpi/metric-defs.ts`, `src/lib/kpi/metrics.ts` (гадаад, KPI модуль)

## 6. Өгөгдлийн хүснэгтүүд (`schema/okr.ts`)
| Хүснэгт | Гол багана | FK / Unique | organization_id |
|---|---|---|---|
| okr_cycles:64 | title, period_type, period_start/end(date), status, created_by | org CASCADE; created_by RESTRICT; idx(org,status) | тийм |
| okr_objectives:86 | cycle_id, level, owner_unit_id, owner_user_id, parent_objective_id, title, status, sort_order | cycle CASCADE; owner_unit SET NULL; owner_user SET NULL; parent_objective_id-д FK БАЙХГҮЙ (:100); created_by RESTRICT | тийм |
| okr_key_results:117 | objective_id, unit, source, auto_metric, start/target/current_value numeric | objective CASCADE | тийм |
| okr_checkins:144 | key_result_id, value numeric, note, created_by | KR CASCADE; created_by RESTRICT | тийм |
Unique/CHECK байхгүй: level/status/unit/source нь varchar (enum CHECK-гүй); owner-level уялдаа (level=user ⇒ owner_user_id not null) DB-д баталгаагүй; numeric нь precision-гүй.

## 7. Server action (`server/actions/okr.ts`, бүгд "use server")
orgId үргэлж `getSessionOrgId()`; бүх query-д `organization_id` шүүлттэй (шалгав).
| Action | Эрх | Tx | Revalidate |
|---|---|---|---|
| getOkrUnitOptions:266 | session; scope-оор шүүнэ (try/catch-гүй) | – | – |
| getOkrCycles:293, getOkrTree:314, getMyOkr:346, getKeyResultCheckins:411 | зөвхөн session (ил тод) | – | – |
| createOkrCycle:451 / activateOkrCycle:509 / closeOkrCycle:512 | `requirePermission("okr:manage")` | үгүй | /okr, /okr/manage |
| createObjective:559 | session + scope (3.4) | үгүй | /okr,/okr/my,/okr/manage |
| updateObjective:652 (title/desc/sort) / setObjectiveStatus:688 / setObjectiveParent:722 / deleteObjective:758 | canManageObjective + мөчлөг not closed | үгүй (delete: шалгалт+delete tx-гүй) | /okr,/okr/my |
| createKeyResult:866 / editKeyResult:921 / deleteKeyResult:1018 | canManageObjective | үгүй | /okr,/okr/my |
| updateKeyResult (check-in):969 | canManageObjective, manual KR | ТИЙМ | /okr,/okr/my |
| getOkrReport:1065 | session; scope (3.19) | – | – |
Audit log: бүх мутацид `writeAuditLog` (`okr.cycle.*`, `okr.objective.*`, `okr.kr.*`). Notify ХАРИН БАЙХГҮЙ.
`setObjectiveParent` UI-д огт ашиглагдаагүй (grep: зөвхөн тодорхойлолт) — 15.9.

## 8. Background / SSE / lazy check
Байхгүй. Авто KR-ийн утга хуудас ачаалах бүрд (`loadTree` → `resolveAutoKrValues`) дахин тооцогдоно (cache-гүй) (`okr.ts:159`). Мөчлөг хугацаа дуусахад автомат хаагдахгүй.

## 9. Мэдэгдэл
Байхгүй (`notify` импорт/дуудлага олдсонгүй). Зорилго align хийгдэх, KR хоцрох, мөчлөг идэвхжих үед хэнд ч мэдэгдэхгүй.

## 10. Үүрэг × үйлдэл
| Үйлдэл | super-admin | org-admin (okr:manage) | :unit менежер (okr:manage:unit) | HR (hr:read) | Энгийн ажилтан |
|---|---|---|---|---|---|
| Харах (мод, түүх) | тийм | тийм | тийм | тийм | тийм (бүгдийг) |
| Мөчлөг үүсгэх/идэвхжүүлэх/хаах | тийм | тийм | үгүй | үгүй | үгүй |
| org зорилго CRUD | тийм | тийм | үгүй | үгүй | үгүй |
| unit зорилго CRUD | бүх | бүх | зөвхөн scope нэгж+удам | үгүй | үгүй |
| user зорилго CRUD/check-in | зөвхөн өөрийнх | зөвхөн өөрийнх | өөрийнх | өөрийнх | өөрийнх |
| Тайлан | org | org | unit | org (`hr:read`) | self |
Тэмдэглэл: org-admin бусдын user-level зорилгыг ЗАСАХ/УСТГАХ чадахгүй (`okr.ts:126`), ажлаас гарсан хүний (owner NULL) зорилгыг хэн ч удирдаж чадахгүй. sidebar: `/okr/report` anyPermission hr:read/okr:manage/okr:manage:unit; `/okr/manage` зөвхөн okr:manage (`sidebar.tsx:180-181`).

## 11. Хэрэглэгчийн урсгал
1. Админ `/okr/manage` → "Мөчлөг үүсгэх" Dialog (`createOkrCycle`, zod, draft) → "Идэвхжүүлэх" (`activateOkrCycle`, confirm-гүй).
2. Админ "Шинэ зорилго" → ObjectiveDialog (түвшин, нэгж, parent, title) → `createObjective` → scope/нэгж/parent шалгалт → INSERT → audit → router.refresh.
3. Зорилгод "+" → KeyResultDialog (гар/авто, unit, start/target/current) → `createKeyResult` (`buildKrValues`).
4. Ажилтан `/okr/my` → "Шинэ зорилго" (fixedLevel=user) → өөрийн; KR нэмнэ; "Ахиц шинэчлэх" CheckinDialog → `updateKeyResult` (tx: KR.current + checkin).
5. Түүх (History) → `getKeyResultCheckins`. 6. Зорилго устгах/цуцлах: түүхтэй → "Цуцлах" confirm; үгүй → "Устгах" confirm.
7. `/okr/report` → мөчлөг сонгоход `getOkrReport` (client useEffect) → түвшин/нэгж/тархалт/ажилтнаар график+хүснэгт.

## 12. Хуудаснууд
| Route | Зорилго | Харагдах үүрэг | Орох зам |
|---|---|---|---|
| /okr | Зорилгын мод (бүх түвшин) | бүх нэвтэрсэн (add root: okr:manage) | sidebar:178 |
| /okr/my | Миний зорилго + нэгж + org контекст | бүх нэвтэрсэн | sidebar:179 |
| /okr/manage | Мөчлөг + бүтэн мод удирдах | okr:manage (`requirePermission`, redirect /forbidden) | sidebar:181 |
| /okr/report | Нэгдсэн тайлан | sidebar-д hr:read/okr:manage/:unit; хуудас нь эрх шалгахгүй (self scope бүгдэд) | sidebar:180 |

## 13. Бусад модультай хамаарал
`performance-evaluations` (`getUserOkrEvalStats` — контекст, `performance-evaluations.ts:182`), KPI (`metric-defs`, `buildUsersMetricResolver` авто KR), HR (`employee_profiles.profile_status`, `hr:read` тайлан), org_units (scope), users, audit. 360° scope хэв маягийг OKR-аас хуулсан (`review/scope.ts:2`).

## 14. Хэрэгжилтийн байдал
Үндсэн цикл (мөчлөг, шатлал, KR, check-in, авто KR, 3 түвшний тайлан) бүрэн ажиллах код. Дутуу: мэдэгдэл, `setObjectiveParent`-ын UI, `:unit` менежерийн root-unit зорилго үүсгэх зам, мөчлөг state machine, KR/check-in засвар. (CLAUDE.md: "Үе 2 pending" — энэ код Үе 2-ын ихэнхийг (`:unit`, авто KR, тайлан) агуулсан.) Ажиллуулж туршаагүй.

## 15. Анзаарсан асуудлууд
1. **Дунд — Авто KR-ийн хугацаа eval-д зөрнө.** `getUserOkrEvalStats` нь `resolveAutoKrValues`-д ҮНЭЛГЭЭНИЙ хугацааг (`periodStart/periodEnd` параметр) дамжуулдаг (`eval-refs.ts:115-121`) харин OKR хуудас мөчлөгийн хугацааг (`okr.ts:159,327`). Нэг KR-ийн ахиц хоёр дэлгэцэд өөр харагдана; үнэлгээний хугацаа мөчлөгөөс хэсэгчлэн давхцвал авто ахиц буруу цонхонд тооцогдоно. Давтах: 2 улирлын авто KR-тэй ажилтны хагас жилийн үнэлгээг нээх.
2. **Дунд — Мөчлөгийн төлөв state machine-гүй.** `setCycleStatus` (`okr.ts:482-507`) from-state шалгадаггүй: `closed→active` дахин нээх, `draft→closed`, давхар activate боломжтой (серверийн action-г шууд дуудвал). Хаагдсан мөчлөгийн түгжээ (3.7) эндээс тайлагдана; олон active мөчлөг зэрэг байж болно.
3. **Дунд — KR устгалт нь check-in түүхийн хамгаалалтыг тойрно.** Зорилго устгахад түүхтэй бол хориглодог (`okr.ts:777-785`) харин `deleteKeyResult` түүхийг CASCADE-аар бүрмөсөн устгана (`okr.ts:1028`, schema:149), UI зөвхөн сануулга өгнө (`OkrTreeView.tsx:193`). Бүх KR-ийг устгаад дараа нь зорилгыг hard delete хийж болно (түүх алга болно).
4. **Дунд — Ажлаас гарсан/устсан хэрэглэгчийн зорилго өнчирнө.** owner_user_id `SET NULL` (schema:97); `canManageObjective` level=user бол `ownerUserId === userId` (`okr.ts:126`) → NULL үед хэн ч (org-admin ч) засах/устгах/цуцлах чадахгүй, мөн тайланд "Ажилтан" нэртэй, `eval-refs` хайхгүй. org-admin-д override байхгүй.
5. **Дунд — :unit менежерийн ажлын урсгал бүрэн биш.** `/okr` дээр root нэмэх товч зөвхөн `okr:manage` (`okr/page.tsx:39,53`) бөгөөд `/okr/manage` зөвхөн `okr:manage` (`manage/page.tsx:16`); харин сервер талд :unit-д unit зорилго үүсгэх зөвшөөрсөн (`okr.ts:589`) ба `getOkrUnitOptions` :unit-д зориулагдсан (:280). Өөрийн нэгжид анхны (parent-гүй) зорилго үүсгэх UI зам алга (зөвхөн дээд зорилгын "Дэд зорилго" товчоор).
6. **Дунд — Тайлан давхар тооцоо/жингүй дундаж.** `avgProgress`, `byLevel` нь org+unit+user бүх зорилгыг нэг пулд дундажлана (`okr.ts:1131-1132,1182`); parent зорилго KR-гүй бол дэд зорилгуудын дундажаар бодогддог (`progress.ts:56-61`) тул ижил ажил олон түвшинд давтан тоологдоно. Бүх дундаж int-ийг дахин дугуйруулсан (дундажийн дундаж). `totalObjectives` ахиц null-тайг ч оруулдаг (:1180) харин avg оруулдаггүй.
7. **Дунд — `hr:read` нь org-ийн бүтэн OKR тайланг (ажилтнаар нэрээр) авна** (`okr.ts:1074`). OKR нь ил тод тул мод бүгдэд харагддаг ч байгаа бодлого "okr" эрхээр биш hr:read-ээр өргөжих нь санамсаргүй байж болзошгүй; `/okr/report` хуудас эрх шалгахгүй (sidebar л нууна, `report/page.tsx`) — self scope бүгдэд зориуд.
8. **Бага — Check-in утга хязгааргүй.** `value` z.coerce.number() (`validators/okr.ts:91`) — NaN үгүй ч `Infinity`/1e400 → `String(Infinity)` numeric руу; Number("Infinity") → ахиц null (`progress.ts:36-37`). Сөрөг/хэт том утга зөвшөөрнө; check-in хийгдсэн KR-ийн start/target-ийг дараа нь `editKeyResult`-оор өөрчилбөл түүхийн утга шинэ хэмжүүртэй зөрнө, түүх хэзээ ч засагдахгүй/устахгүй.
9. **Бага — `setObjectiveParent` (action) UI-гүй.** Align зөвхөн үүсгэх үед (`OkrDialogs.tsx:128-139` isEdit үед нуугдана). Alignment холбоос хожим өөрчлөх арга алга; `parent_objective_id` FK-гүй (schema:100) тул гараар DB-д устгавал өнчин ID үлдэнэ (UI `roots`-д "root" болж харагдана `okr.ts:243-245`).
10. **Бага — Race/транзакц.** `deleteObjective`: дэд/түүх шалгалт ба DELETE tx-гүй (`okr.ts:769-788`) — зэрэг check-in/дэд зорилго орвол алдагдал. `createObjective` align шалгалт + insert tx-гүй. Нэг KR-д зэрэг check-in: сүүлийн бичсэн нь current болно (OK, түүх хоёулаа үлдэнэ).
11. **Бага — UI алдаа залгигдана.** `runStatus`, `confirmAction` (`OkrTreeView.tsx:79-89`) болон `OkrCycleManager.transition` (:33-35) серверийн `{ok:false}` үр дүнг үл тоож toast/алдаа үзүүлэхгүй (CLAUDE.md "toast on actions" зөрчил). Идэвхжүүлэх/хаах товч confirm dialog-гүй — хаах нь чухал үйлдэл (:41,48). `getOkrUnitOptions` try/catch-гүй (`okr.ts:266`).
12. **Бага — Мэдэгдэл огт байхгүй** (зорилго оноох/холбох/мөчлөг идэвхжих/хаахад) — 9-р хэсэг.
13. **Бага — Тайлангийн client race.** `OkrReportClient.tsx:49-56` мөчлөг хурдан сольвол хоцорсон хариу сүүлийг дарж бичиж болно (cancel/seq-гүй).
14. **Бага — Шууд өнгө.** `OkrReportClient.tsx:22-27,196-202,243` hex (#22c55e, #94a3b8, #1e293b…) ба inline `style={{color}}` (:32,105); `okr-ui.tsx:12-15` `bg-slate-400/green-500/amber-500/red-500` (palette — зөвшөөрөгдсөн ч `--success/--warning` токен байхгүйгээс). `OkrTreeView.tsx:303` `bg-amber-100 … dark:` хослол зөв; `OkrTreeView.tsx:240` inline `boxShadow: var(--shadow-sm)` (токен, OK) ба `marginLeft` inline (хүлцэх).
15. **Бага — Шатлалын мод depth × 20px margin, гүн шатлалд мобайл дээр горизонтал дэлгэц давж болзошгүй** (`OkrTreeView.tsx:240`); эрсдэл бага (max 3 түвшин).
16. **Бага — Float.** KR numeric нь string↔Number хөрвүүлэлттэй (`okr.ts:200-203`), авто percent `round1` (`auto-progress.ts:184`) ба дараа нь keyResultProgress `Math.round`; мөнгөн (`currency`) KR-д ч JS float (том тоо/бутархай) — тоог зөвхөн харуулах/хувь болгоход ашиглах тул бага.
17. **Мэдээлэл — RLS байхгүй**; бүх query org шүүлттэй. Org шүүлтгүй query: зөвхөн `getUnitScopeIds` доторх `userOrgUnits` (`rbac/index.ts:176-179`, userId-аар; гадаад). UTC+8: `period_start/end` date string харьцуулалт, `createdAt.toISOString()` → `formatDateTime` (client-д) — цагийн бүс зөв эсэх "Шалгах боломжгүй".

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/okr/_components/CycleSelect.tsx
- [x] src/app/(app)/(guarded)/okr/_components/OkrCycleManager.tsx
- [x] src/app/(app)/(guarded)/okr/_components/OkrDialogs.tsx
- [x] src/app/(app)/(guarded)/okr/_components/OkrTreeView.tsx
- [x] src/app/(app)/(guarded)/okr/_components/okr-ui.tsx
- [x] src/app/(app)/(guarded)/okr/manage/page.tsx
- [x] src/app/(app)/(guarded)/okr/my/page.tsx
- [x] src/app/(app)/(guarded)/okr/page.tsx
- [x] src/app/(app)/(guarded)/okr/report/_components/OkrReportClient.tsx
- [x] src/app/(app)/(guarded)/okr/report/page.tsx
- [x] src/db/schema/okr.ts
- [x] src/lib/okr/auto-progress.ts
- [x] src/lib/okr/eval-refs.ts
- [x] src/lib/okr/progress.ts
- [x] src/lib/validators/okr.ts
- [x] src/server/actions/okr.ts
