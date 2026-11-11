# Coverage U3 (урсгал/платформ): tasks, requests, letters, auth-rbac, platform, audit, files, org-structure

Тест файлууд: `src/lib/tasks/{rules,validators}.test.ts`, `src/lib/org-structure/tree.test.ts`, `src/lib/rbac/rbac.test.ts`,
`src/lib/requests/rules.test.ts`, `src/lib/letters/rules.test.ts`, `src/lib/files/rules.test.ts`, `src/lib/audit.test.ts`.
SEC-001 / org-id параметр / unguarded action: `tests/unit/static-guards.test.ts`-д аль хэдийн бэхлэгдсэн (давхардуулаагүй).

| Q/олдвор | Дүрэм (товч) | Тест (файл) | Төлөв |
|---|---|---|---|
| Q-12 | Хувь=cohort, тоо=үйлдлийн огноо (tasks/requests тайлан) | - | гаргаагүй: тайлангийн тооцоо SQL-д шигтгэгдсэн (getRequestReport); U1 kpi-тэй хамт 4-р үе шат |
| Q-19 | Cross-org тусгаарлалтын тест; RLS 3-р үе шат | tests/e2e (U-guard e2e), rules/tree.test.ts (ORG-003) | e2e / хэрэгжээгүй (RLS: 3-р үе шат) |
| Q-20 | ':unit' загвар; түлхүүр тусдаа эрх | rbac/rbac.test.ts | pass (түлхүүр яг таарна, :unit өргөнийг орлохгүй). `user_roles.org_unit_id` багана хасах = хэрэгжээгүй (4-р үе шат) |
| Q-21 | `tasks:assign:org` тусдаа эрх; organizations:update нууц тэмдэг биш | tasks/rules.test.ts | known-bug Q-21 (+ pass: tasks:assign ганцаараа wide биш) |
| Q-22 | Идэвхгүй байгууллагын хэрэглэгч нэвтрэхгүй | - | гаргаагүй: sign-in hook (better-auth+DB) дотор; org.is_active шалгалт байхгүй (AUTH-002) - e2e/4-р үе шат |
| Q-23 | Идэвхгүй болгох/дүр өөрчлөх үед session устгах | - | гаргаагүй: toggleUserActive/assignRole DB+session. Одоо зөвхөн resetUserPassword устгана; бусад хэрэгжээгүй (4-р үе шат) |
| Q-24 / AUTH-003 | Дүрийн org = хэрэглэгчийн org эсвэл NULL | rbac/rbac.test.ts | known-bug AUTH-003 (x2: org-admin, super-admin); pass: өөрийн org дүр, системийн дүрийн эрх |
| Q-25 | Нууц үг: min 8 + blocklist + throttling + forceChange засвар | - | гаргаагүй: schema нь change-password.ts ("use server")-д локал; blocklist/throttling/AUTH-001 = хэрэгжээгүй (4-р үе шат) |
| Q-26 | Compliance fail-open + log; authz fail-closed | - | гаргаагүй: compliance-guard.ts нь U4 (quiz)-ийн хүрээ; authz fail-closed: getMyPermissions catch->[] (DB), requirePermission throw - e2e |
| Q-27 / FILE-002 | Эзэмшигч + files:manage админ засах/устгах/шилжүүлэх | files/rules.test.ts | pass (эзэмшигч). Админ/өнчин = хэрэгжээгүй: "админ" гэж хэн болох нь тодорхойгүй (бүх action files:manage шаарддаг) → DECISIONS D-17; эзэмшил шилжүүлэх = 4-р үе шат |
| FILE-003 / Q-27 | Давхар нэр дарахгүй '(2)' | - | хэрэгжээгүй (4-р үе шат); одоогийн дарж бичих логик uploadRepositoryFile дотор DB-тэй хутгалдсан (гаргаагүй) |
| Q-28 / REQ-004 | request:manage: бүх хүсэлт харах + reassign | - | хэрэгжээгүй (4-р үе шат) |
| Q-29 / LET-002 | Хүлээн авагч ≤500, агуулга ≤20 000 | letters/rules.test.ts | known-bug LET-002 (x2); pass: dedupe, subject ≤500, min 1 хүлээн авагч, enum |
| Q-30 | Нэгж аудитор = зөвхөн сонгосон (+ сонголтоор дэд) | - | хэрэгжээгүй (4-р үе шат, resolveUnitAudience helper). Tasks-ийн assigner scope (өөрийн + удам) нь тусдаа, org-structure/tree.test.ts pass |
| Q-31 | Харах эрх = бүх гишүүнчлэл; тооцоо = үндсэн нэгж | org-structure/tree.test.ts, tasks/rules.test.ts | pass (олон үндэс, хүрээ шалгалт). TASK-004 known-bug |
| TASK-004 | Үндсэн нэгжгүй авагч unit-scope-ийг тойрно | tasks/rules.test.ts | known-bug TASK-004 |
| Q-33 | Нэг validateUpload helper, allowlist+magic bytes, хэмжээ | files/rules.test.ts (хориотой өргөтгөл, нэр цэвэрлэгээ) | хэсэгчлэн pass (одоогийн repo-ийн blocklist); нэг helper/magic bytes = хэрэгжээгүй (4-р үе шат); FILE-001/004/005/006, PLAT-002, REQ-005: e2e/гар (multipart, хост тохиргоо) |
| Q-34 | Текстийн дээд урт 20 000 (захидал/хариу) | letters/rules.test.ts | known-bug LET-002 (захидал), known-bug Q-34 (хариу). Tasks/чат текст = хэрэгжээгүй (тоо тогтоогдоогүй) |
| Q-35 | Ажлаас гарахад нээлттэй даалгаврыг менежерт шилжүүлэх | - | хэрэгжээгүй (4-р үе шат) |
| Q-36 | Даалгавар/хүсэлтийн 'шилжүүлэх', орлогч | - | хэрэгжээгүй (4-р үе шат) |
| Q-43 | Даалгаврын загвар: код үнэн (CLAUDE.md засвар) | - | гар (баримтын засвар, тестгүй) |
| Q-44 / TASK-008 | Хаасныг reopen; returned цуцлах; in_progress авто; шилжилт серверт хатуу | tasks/rules.test.ts | pass (шилжилтийн хүснэгт, эрх) / known-bug TASK-008 (returned цуцлах). Reopen, startTask хасах, in_progress авто = хэрэгжээгүй (4-р үе шат) |
| TASK-001 / TASK-006 / REQ-001 | UPDATE-д `WHERE status` guard (race) | - | гаргаагүй: SQL WHERE-ийн шинж, DB шаардлагатай - e2e/concurrency (4-р үе шат) |
| TASK-002, TASK-003, PLAT-003 | getLatestExtensionRequest org шалгалтгүй; collectDescendantUnitIds "use server"-ээс export | - | TASK-003/PLAT-003: static-guards (SEC-001 анги) хамарна; TASK-002: e2e/гар. Сануулга: export-ыг хасахад annual-leave.ts, employee-extra*.ts (U2) импорт өөрчлөгдөнө |
| TASK-005 | tasks:assign эрхтэй хэн ч бүх даалгаврыг харна | tasks/rules.test.ts | pass (одоогийн ажиллагааг тайлбарласан; зөв дүрэм батлагдаагүй) |
| TASK-007 | 'Дөхсөн' мэдэгдэл атомик биш, await notify | tasks/rules.test.ts (зөвхөн formatDueSoonRemaining) | pass (текст форматлалт); атомик/await = гаргаагүй: DB+notify уялдсан (Q-60, 4-р үе шат) |
| TASK-009 / Q-51 | Due = өдрийн 23:59:59 UB; өнөөдөр зөвшөөрнө | tasks/validators.test.ts | known-bug TASK-009 (x2: createTasks, requestExtension); pass: өнгөрсөн татгалзах, ирээдүй зөвшөөрөх, буруу огноо |
| Q-51 | Дөхсөн мэдэгдэл 24ц өмнө, өнгө 2 хоногийн өмнөөс; хэтэрсэн = маргааш | - | гаргаагүй: SQL `lte/gt/lt(dueDate)` дотор (checkDueSoon/getOverdueTasks); хэрэгжээгүй (4-р үе шат) |
| Q-47 | new→шууд completed/rejected; нээх нь төлөв өөрчлөхгүй; 'Хүлээн авлаа' товч | requests/rules.test.ts | pass (new→completed/rejected, терминал) / known-bug REQ-003 (нээхэд авто in_progress). 'Хүлээн авлаа' товч, read_at тусад нь = хэрэгжээгүй (4-р үе шат) |
| Q-49 | Шилжилтийн хүснэгт, терминал буцахгүй (tasks, requests) | tasks/rules.test.ts, requests/rules.test.ts | pass; reopen = хэрэгжээгүй |
| REQ-002, REQ-005, REQ-006 | Хавсралтын хандалт, мета, тайлангийн timezone | requests/rules.test.ts (хавсралтын угтвар) | хэсэгчлэн pass (угтвар); бусад e2e/гар |
| Q-50 | Бүх 'өнөөдөр' = Asia/Ulaanbaatar нэг helper | tasks/validators.test.ts (TASK-009 дундуур) | known-bug TASK-009 хамарна; нийтлэг tz helper (src/lib/utils/*) = хэрэгжээгүй, нийтлэг файл тул хүрээгүй |
| Q-60 | Мэдэгдлийн нэгдсэн дүрэм (void notify, нэг зам) | - | гаргаагүй: notify() нь U2-ийн notifications; tasks/letters-д `await notify` (requestExtension, checkDueSoon) - 4-р үе шат |
| Q-61 / AUD-001 / AUD-002 | Audit: заавал бүртгэх жагсаалт, failure+IP, tx дотор, INSERT-only, хадгалалт | audit.test.ts | pass (талбарын mapping, default). IP/tx = гаргаагүй: `writeAuditLog`-ийн интерфейс өөрчлөлт шаардана (одоо ipAddress/tx параметргүй), засвартай хамт тест (4-р үе шат). Бусад action-д audit дуудлага байхгүй (AUD-001 гол хэсэг), INSERT-only/хадгалалт 12с+5ж = хэрэгжээгүй (4-р үе шат) |
| ORG-001 | unit_types update/delete-д org шалгалтгүй | - | e2e (cross-org isolation): action DB-д шууд update хийдэг, цэвэр логикгүй |
| ORG-002 | deleteOrgUnit чимээгүй cascade | - | гаргаагүй: DB cascade/FK; e2e |
| ORG-003 | Cross-org parent/unitType/position лавлагаа | org-structure/tree.test.ts | known-bug ORG-003 (parent). unitType/position/orgUnit лавлагаа = e2e |
| ORG-004, ORG-005, ORG-006 | Атомик биш томилгоо/байгууллага үүсгэх; deletePosition шалгалт | - | гаргаагүй: DB транзакц/FK шинж, цэвэр логик байхгүй - e2e |
| ORG-007 | Админ хуудас guard()-гүй | tests/unit/static-guards, e2e access matrix | e2e |
| Q-31 (cycle) / нэгжийн мод | Эцэг солих: өөрийгөө/удмыг эцэг болгохгүй; cascade disable жагсаалт | org-structure/tree.test.ts | pass |
| PLAT-001 | HR upload folder параметр traversal | files/rules.test.ts | known-bug PLAT-001 |
| PLAT-002, PLAT-004..007 | Аватар upload шалгалт, layout 11 query, security header, dark variant, format helper | - | гаргаагүй/e2e/гар: IO, хост тохиргоо, CSS |
| AUTH-001, AUTH-002, AUTH-004..009 | forceChangePassword, session/идэвхгүй, эрхийн тааз, org шүүлт, email case, RLS, endpoint, gate | - | e2e/гар (DB+session); AUTH-005/AUTH-007 cross-org e2e |
| FILE-001, FILE-004, FILE-005, FILE-006 | bodySizeLimit, upload шалгалт, /uploads entity хандалт, delete* эзэмшил | - | e2e/гар |
| LET-001 | sendLetter attachments шалгадаггүй | - | гаргаагүй: шалгалт огт байхгүй, tx дотор; e2e (4-р үе шат) |
| LET-003, LET-004 | read_at render дунд; жагсаалт бүгдийг татна | - | гаргаагүй: DB/render; e2e |

## Нэгтгэл
pass: ~20 дүрэм/бүлэг (U3: 73 pass тест), known-bug: 17 тест (TASK-004, TASK-008, TASK-009 x2, Q-21, AUTH-003 x2, ORG-003, REQ-003, LET-002 x2, Q-34, FILE-002 x2, PLAT-001, AUD-001, AUD-002), e2e/гар: ORG-001/002/004-007, AUTH-*, FILE-*, PLAT-002/004-007, LET-001/003/004, REQ-002/005/006, TASK-002, Q-19, Q-22, Q-23, Q-26; хэрэгжээгүй (4-р үе шат): Q-28, Q-30, Q-35, Q-36, Q-44 (reopen), Q-47 (товч), Q-25, Q-33 (нэг helper), FILE-003 '(2)', Q-61 (хадгалалт/INSERT-only).

## Гаргасан функцүүд
Бүгдийг production код дуудна (test-only export байхгүй); ажиллагаа бит бүрээрээ хэвээр (шалгалтын дараалал, query тоо, мессеж).

| Шинэ файл | Функц | Аль action-аас (мөр) |
|---|---|---|
| src/lib/org-structure/tree.ts | collectUnitTreeIds | server/actions/tasks.ts collectDescendantUnitIds; lib/rbac/index.ts getUnitScopeIds |
| src/lib/org-structure/tree.ts | collectDescendantIds, checkParentSelf, checkParentCycle | server/actions/org-units.ts updateOrgUnit, toggleOrgUnitActive (локал collectDescendantIds устгагдсан) |
| src/lib/tasks/rules.ts | checkStartTask, checkSubmitTask, checkReturnTask, checkCloseTask, checkCancelTask | tasks.ts startTask / submitTask / returnTask / closeTask / cancelTask |
| src/lib/tasks/rules.ts | checkRequestExtension, checkExtensionPending, checkExtensionReviewer, checkApprovedExtensionDate | tasks.ts requestExtension, reviewExtensionRequest |
| src/lib/tasks/rules.ts | hasOrgWideAssignPermission, isTaskParty, hasTaskOverviewPermission, findOutOfScopeAssignees, formatDueSoonRemaining | tasks.ts resolveAssignerScope, getTaskById, createTasks, checkDueSoonNotifications |
| src/lib/rbac/match.ts | hasSuperAdminRole, isPermissionGranted, isAnyPermissionGranted | lib/rbac/index.ts isSuperAdmin, requirePermission, requireAnyPermission |
| src/lib/rbac/assign-role.ts | checkRoleAssignable | server/actions/roles.ts assignRoleToUser |
| src/lib/requests/rules.ts | checkCompleteRequest, checkRejectRequest, shouldAutoStartOnOpen, requestAttachmentPrefix | server/actions/service-requests.ts completeRequest, rejectRequest, getRequest, createRequest |
| src/lib/letters/rules.ts | dedupeRecipients, normalizeReplyBody | server/actions/letters.ts sendLetter, sendLetterReply |
| src/lib/files/rules.ts | sanitizeRepositoryFileName, checkUploadExtension, canModifyRepositoryItem | server/actions/file-repository.ts uploadRepositoryFile + 8 эзэмшлийн шалгалт (renameFolder, deleteFolder, setFolderShares, renameFile, deleteRepositoryFile, deleteFolderCascade, moveFolder, moveFile) |
| src/lib/files/rules.ts | resolveHrStorageFolder | server/actions/hr-file-upload.ts uploadHrFile |

Өөрчилсөн action/lib файл: tasks.ts, service-requests.ts, letters.ts, roles.ts, org-units.ts, file-repository.ts, hr-file-upload.ts, lib/rbac/index.ts.

## Эргэлзээтэй зүйлс
- `canModifyRepositoryItem` ба `checkRoleAssignable` нь `isFilesAdmin`/`userOrgId` оролтыг одоогоор ашигладаггүй (хүлээн авдаг, засварын дараа ашиглана; дуудагч `isFilesAdmin: true` дамжуулдаг - requirePermission давсан тул). Production ажиллагаа хэвээр.
- FILE-002: "files:manage админ" ба бүх action аль хэдийн files:manage шаарддаг тул дүрмийн яг утга (эзэмшигч files:manage-гүй байж болох уу) тодорхойгүй; known-bug нь admin=true-г зөвшөөрөх чиглэлийг бэхэлсэн.
- TASK-005 нь батлагдсан дүрэмгүй тул зөвхөн одоогийн ажиллагааг тайлбарласан pass тест.
- collectDescendantUnitIds-ийн export хэвээр (PLAT-003/TASK-003); устгахад U2 файлуудын импорт өөрчлөгдөнө.
