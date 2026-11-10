# Шалгах олдворууд — G3

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| EVAL-002 | Ноцтой | Эцэслэсэн (`completed`) үнэлгээг хязгааргүй, түүх/шалтгаангүй дахин бичнэ | `PE:714-729` (`wasCompleted` ч үргэлжлүүлэн UPDATE), audit `PE:744-756` |
| KPI-001 | Ноцтой | Биелэлт % хязгааргүй (>120%) ба жингийн нийлбэр шалгалтгүй (Q-09) | `src/lib/kpi/compute.ts:77-78` (fulfillmentPct), `:96-105` (нийт оноо), `src/lib/validator |
| MEET-001 | Ноцтой | Даатгагдсан мэргэжилтэн хурлыг нээж чадахгүй (даатгалын урсгал эвдэрхий) | `src/server/actions/meetings.ts:588-604` (`getMeetingById` access check), `:518-525` (`get |
| MEET-003 | Ноцтой | Дундаж оноонд үнэлэгдээгүй хариуцагч 0-ээр орно (Q-04/Q-05-ыг зөрчсөн) | `src/lib/utils/meeting-utils.ts:4-8`; `src/server/actions/meetings.ts:488-494,540-546` (SQ |
| MEET-004 | Ноцтой | Хурал/үүрэг HARD delete: үнэлсэн оноо, KPI түүх устана (Q-45) | `src/server/actions/meetings.ts:691` (`db.delete(meetings)`), `:737` (`db.delete(meetingAs |
| R360-001 | Ноцтой | Үр дүн мөчлөг хаагдахаас өмнө нээлттэй: нэг үнэлэгчийн оноог differencing-ээр гаргаж авна | `src/server/actions/review-report.ts:82-118` (`cycleStatus` татсан ч шалгадаггүй, `:95` / |
| DASH-001 | Дунд | "Нийт ажилтан" Q-13-ийн дүрмээс өөр | `src/app/(app)/(guarded)/dashboard/page.tsx:25` |
| DASH-002 | Дунд | Албан тушаалын төрлөөр ажилтны задаргаа join-оор үржинэ | `dashboard/page.tsx:40-59` (`employeeAppointments` `is_current=true` ба subtype `IN (undse |
| EVAL-001 | Дунд | Статус race: ажилтны өөрийн үнэлгээ `completed`-ийг дарж бичнэ, lost update | `PE:609-621` (`submitSelfEvaluation` UPDATE), `PE:717-729` (`finalizeEvaluation` UPDATE), |
| EVAL-003 | Дунд | Оноо→зэрэг босго 6 газар өөр (Q-03) | Q-хүснэгтийн Q-03 мөрийн жагсаалт (`EV/[id]/page.tsx:152-155`, `FinalEvaluationPanel.tsx:2 |
| EVAL-004 | Дунд | Dashboard-ын "Шилдэг / Анхаарал шаардсан" босгогүй, эрэмбийн хэсгээр (Q-06) | `src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalPerformerTable.tsx:49-50`, |
| EVAL-005 | Дунд | Сервер талын шалгалт дутуу: self хүлээхгүй, идэвхтэй эсэх, огнооны нийцэл (Q-07) | `PE:297-307` (ажилтан зөвхөн org-д байгаа эсэх; `profileStatus` үгүй), `PE:295-336`/`valid |
| EVAL-006 | Дунд | Лавлагаа (KPI/хурал/OKR) snapshot-гүй: дууссан үнэлгээний хуудас өдөр бүр өөрчлөгдөнө | `PE:164-222` (`getEvaluationReferences`), дуудлага `PE:510` (`getEvaluationById` бүрт live |
| EVAL-007 | Дунд | Шинэ байгууллагын org-admin эдгээр эрхийг авдаггүй: `evaluation:manage`, `meeting:manage`, `meeting:evaluate`, `tasks:assign` | `src/lib/default-roles.ts:6-29` (`ORG_ADMIN_PERMISSION_KEYS`), харьцуулалт `scripts/seed.t |
| EVAL-008 | Дунд | `:unit` хүрээ: зөвхөн primary нэгж (Q-31) ба хэрэглэгчийн БҮХ гишүүнчлэлээр | `PE:144-162` (`getScopedEmployeeProfileIds` `isPrimary=true`), `src/lib/rbac/index.ts:175- |
| KPI-002 | Дунд | Manual утга хугацаа яг таарахгүй бол "оруулаагүй" болно (Q-10) | `src/lib/kpi/compute.ts:~164-176` (`computeUserKpi` manual query: `periodStart/periodEnd` |
| KPI-003 | Дунд | Огнооны хил DB-ийн TZ (UTC)-ээр: `::date` (Q-51/Q-12) | `src/lib/kpi/metrics.ts:43-46` (`closed_at::date`, `created_at::date`), `:77` (`evaluated_ |
| KPI-004 | Дунд | `attendance` метрик "хуваарьт өдөр" ч "Ажилласан өдөр" гэж нэрлэгдсэн (Q-11) | `src/lib/kpi/metric-defs.ts:~63-68` (label "Ажилласан өдөр"), `metrics.ts:~140-165` (`is_d |
| KPI-005 | Дунд | Хурлын оноо KPI-д: re-edit `evaluated_at`-ийг цэвэрлэж оноог хугацаа хооронд шилжүүлнэ; "хэмжих суурь" шошго алга (Q-05/Q-12) | `metrics.ts:77-96` (`status='evaluated'` + `evaluated_at::date`), `meetings.ts:1072-1083` |
| KPI-006 | Дунд | Хүрээ (scope): primary-only, давхар мөр, primary-гүй хэрэглэгч алга болно (Q-31) | `src/server/actions/kpi.ts:453-465` (`isPrimary=true` join — олон primary-д давхардана), ` |
| KPI-007 | Дунд | Өгөгдөлгүй үед count метрик 0% (улаан), percent метрик null (хасагдана) — тогтворгүй | `src/lib/kpi/metrics.ts:~405-422` (resolver: `task_count ?? 0`, `request_completed ?? 0`, |
| KPI-008 | Дунд | Тайлангийн популяци Q-13-тай зөрнө: `users.is_active` шалгахгүй, профайлгүй хасагдана | `src/server/actions/kpi.ts:455-467` (`employeeProfiles.profileStatus='active'` л) |
| MEET-002 | Дунд | Target хэрэглэгч хурлын бусад бүх хариуцагчийн биелэлт, оноо, үнэлгээний тайлбарыг харна | `src/server/actions/meetings.ts:606-646` (targets query — assignee шүүлтгүй), `:630` `fulf |
| MEET-005 | Дунд | "Хугацаа хэтэрсэн" UTC-ээр: UB-д 08:00-аас хэтэрсэн (Q-51) | `src/server/actions/meetings.ts:1408` (`today = new Date().toISOString().substring(0,10)`) |
| MEET-006 | Дунд | Биелэлт/үнэлгээний UPDATE-үүдэд status guard байхгүй (TOCTOU) | `src/server/actions/meetings.ts:1053` (`writeFulfillment` assigned), `:1072-1083` (re-edit |
| MEET-007 | Дунд | Өөрийгөө үнэлэх боломжтой | `src/server/actions/meetings.ts:1266-1309` (`evaluateTarget`), UI `TargetRow.tsx:54` |
| MEET-008 | Дунд | Зөвхөн `meeting:evaluate` эрхтэй хүн үнэлэх хуудсандаа хүрэхгүй | `src/server/actions/meetings.ts:120-122` (`canManageMeetings` зөвхөн `*`/`meeting:manage`) |
| OKR-001 | Дунд | Мөчлөгийн төлөвт state machine үгүй: closed→active дахин нээх, давхар active (Q-49) | `src/server/actions/okr.ts:482-507` (`setCycleStatus` — `UPDATE ... WHERE id,org`, одоогий |
| OKR-002 | Дунд | Зорилгын төлөв дурын шилжилт, KR устгал check-in түүхийн хамгаалалтыг тойрно | `okr.ts:688-719` (`setObjectiveStatus` WHERE-д status үгүй, `:702`), `:1018-1028` (`delete |
| OKR-003 | Дунд | Авто KR-ийн хугацаа үнэлгээнд мөчлөгөөс өөр: нэг KR хоёр дэлгэцэд өөр утга | `src/lib/okr/eval-refs.ts:115-121` (`resolveAutoKrValues(..., periodStart, periodEnd)` — Ү |
| OKR-004 | Дунд | Ажлаас гарсан хэрэглэгчийн user-түвшний зорилго өнчирнө | `okr.ts:121-132` (`canManageObjective` — `level==="user"` бол зөвхөн `ownerUserId === user |
| OKR-005 | Дунд | Тайлангийн дундаж давхар тоолно (parent+child), "дундажийн дундаж" | `okr.ts:1131-1132,1180-1183`, `lib/okr/progress.ts:56-61` |
| R360-002 | Дунд | Нууцлалын амлалт ба бодит харагдац зөрүүтэй (Q-15) | `ReviewFormClient.tsx:86-89` ("Таны санал нэр нууцаар цуглуулагдана" — manager-д ч), `revi |
| R360-003 | Дунд | Нэргүй бүлгийн доод хязгаар 2 (Q-15 → 3), текстийн хаалганд manager тоологдоно | `review-cycles.ts:78` (`min(2)`), `src/db/schema/review360.ts:42-44` (`REVIEW_PEER_MIN=2`) |
| R360-004 | Дунд | Эхлүүлэх/хаах нөхцөл дутуу, pending үнэлгээ `expired` болдоггүй (Q-16) | `review-cycles.ts:754-758` (зөвхөн ≥1 subject), `:809-821` (хаахад pending хөндөхгүй), `re |
| R360-005 | Дунд | Мөчлөгийн статус/илгээлтэд race: UPDATE-д status guard байхгүй, tx-гүй олон алхам | `review-cycles.ts:761-764,819-822` (`start/close`), `review-take.ts:204-207` vs tx `:235-2 |
| R360-006 | Дунд | Ур чадвар мөчлөгт "хөлдөөгдөөгүй": явцад нэмэх/идэвхгүй болгох нь босгыг хуурамч болгоно | `review-take.ts:210-230` (идэвхтэй ур чадвар бүрт оноо шаардана), `review-report.ts:155-15 |
| R360-007 | Дунд | Subject өөрийн үр дүнд UI-аас хүрэх зам алга (Q-16 "хаагдсаны дараа subject-д") | `ReviewCycleDetailClient.tsx:253` (цорын ганц холбоос), `MyReviewsClient.tsx`, `src/compon |
| TASK-001 | Дунд | Статусын шилжилтэд race: UPDATE-д `status` guard байхгүй | `src/server/actions/tasks.ts:653,697,754,809,870` (SELECT нь `:642-648,680-686,741-748,792 |
| TASK-002 | Дунд | `getLatestExtensionRequest` org/оролцогчийн шалгалтгүй | `src/server/actions/tasks.ts:992-1013` |
| TASK-003 | Дунд | `collectDescendantUnitIds` эрх/session шалгалтгүй public action | `src/server/actions/tasks.ts:45-71` (импорт: `annual-leave.ts:798,950,957`, `employee-extr |
| TASK-004 | Дунд | Primary нэгжгүй авагчид unit-scope шалгалт алгасагдана | `src/server/actions/tasks.ts:552` |
| TASK-005 | Дунд | `tasks:assign` эрхтэй хэн ч байгууллагын БҮХ даалгаврын дэлгэрэнгүйг харна | `src/server/actions/tasks.ts:414-420` |
| TASK-006 | Дунд | Сунгалт: "нэг pending" шалгалт race, шийдвэр status guard-гүй | `src/server/actions/tasks.ts:1038-1052` (pending шалгалт ба insert tx-гүй), `:1093-1130` ( |
| TASK-007 | Дунд | "Хугацаа дөхсөн" мэдэгдэл атомик биш, хуудас бүрт дуудагдана | `src/server/actions/tasks.ts:907-950` (`:936` `await notify`, `:945` flag шинэчлэл); дуудл |
| TASK-008 | Дунд | Q-44 шилжилтийн зөрүү: `in_progress` хүрэх боломжгүй, `returned` цуцлагдахгүй, reopen үгүй | `src/server/actions/tasks.ts:638-669` (`startTask` — ямар ч UI дуудахгүй), `:865` (`["new" |
| TASK-009 | Дунд | Q-51 "хугацаа" дүрэм зөрж байна (яг цаг, UTC `min`) | `src/lib/validators/tasks.ts:15-17,58-61` (`d <= new Date()`), `tasks.ts:559` (`new Date(d |
