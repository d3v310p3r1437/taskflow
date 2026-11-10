# Шалгах олдворууд — G1

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| AUTH-001 | Ноцтой | `forceChangePassword` одоогийн нууц үг/төлөв шалгадаггүй: хулгайлагдсан session = данс булаалт | `src/server/actions/change-password.ts:25-61` |
| AUTH-002 | Ноцтой | Идэвхгүй хэрэглэгч/байгууллага нэвтэрсэн session-ээрээ (7 хоног) ажиллаж, нэвтрэх шалгалтыг том/жижиг үсгээр тойрч болно | `src/lib/auth/server.ts:28-42`, `src/lib/rbac/index.ts:27-33,78-104`, `src/server/actions/ |
| AUTH-003 | Ноцтой | `assignRoleToUser` дүрийн байгууллагыг шалгадаггүй (Q-24) | `src/server/actions/roles.ts:~384-428` (шалгалтууд `:414`, insert `:425`) |
| AUTH-004 | Ноцтой | `setRolePermissions`-д эрхийн таазгүй: org-admin өөртөө платформын түвшний эрх олгоно | `src/server/actions/roles.ts:307-361`; `src/server/actions/organizations.ts:~79-100` (`cre |
| ORG-001 | Ноцтой | Нэгжийн төрлийн (unit_types) update/move/delete/toggle/getById-д org шалгалт огт байхгүй | `src/server/actions/unit-types.ts:27-32` (`getUnitTypeById`), `:74-95` (`updateUnitType`), |
| ORG-002 | Ноцтой | `deleteOrgUnit` зөвхөн дэд нэгж шалгаж, гишүүд/томилгоо/ХАБЭА/амралтын дүрмийг чимээгүй cascade-ээр устгана | `src/server/actions/org-units.ts:~346-389` (устгал `:382`); cascade: `src/db/schema/users. |
| PLAT-001 | Ноцтой | HR upload-ийн `folder` параметр клиентээс орж замын traversal хийнэ (мөн өөр байгууллагын хавтас руу бичнэ) | `src/server/actions/hr-file-upload.ts:17-32` (`storageFolder = superAdmin ? folder : \`${o |
| AUD-001 | Дунд | Q-61-ын "заавал бүртгэх" жагсаалтын ихэнх үйлдэл audit-д орохгүй; `failure` ба IP хэзээ ч бичигдэхгүй | `src/server/actions/{organizations,users,positions,org-units,unit-types,assignments}.ts` ( |
| AUD-002 | Дунд | Audit бичилт алдааг залгиж, мутацийн транзакцаас гадуур; append-only/хадгалалт хэрэгжээгүй | `src/lib/audit.ts:19-37`, `src/db/schema/audit.ts:7-9` (`organization_id … onDelete cascad |
| AUTH-005 | Дунд | `getUserRoles(userId)` org шүүлтгүй (өөр байгууллагын хэрэглэгчийн дүр уншигдана) | `src/server/actions/roles.ts:92-109` |
| AUTH-006 | Дунд | И-мэйл том/жижиг үсгээр хадгалагдаж, үсэгтэй имэйлтэй хэрэглэгч нэвтэрч чадахгүй; давхардлын шалгалт case-sensitive | `src/server/actions/users.ts:178-188,241,~357-367,429`; `src/lib/validators/users.ts:23` |
| AUTH-007 | Дунд | Тенант тусгаарлалт бүхэлдээ app-level (RLS байхгүй); шинэ цоорхой тус бүр шууд org хоорондын алдагдал | репо даяар (`CREATE POLICY`/`set_config` 0); жишээ: ORG-001, AUTH-003, AUTH-005 |
| AUTH-008 | Дунд | Better-Auth endpoint-ууд өргөн нээлттэй: sign-up идэвхтэй, `disableSignUp`/rate-limit тохиргоо байхгүй | `src/lib/auth/server.ts:21-24`, `src/app/api/auth/[...all]/route.ts`, `src/proxy.ts:3-8,35 |
| AUTH-009 | Дунд | Gate-ууд (mustChangePassword, on_leave, compliance, quiz-taker, no-access) зөвхөн layout-д; server action/API-д үйлчлэхгүй | `src/app/(app)/layout.tsx:49-111`, `src/app/(app)/(guarded)/layout.tsx:22-54`, `src/lib/co |
| NOTIF-001 | Дунд | Индексгүй + `getUnreadCount` бүх уншаагүй мөрийг татаж тоолно (60 сек тутам polling) | `src/server/actions/notifications.ts:~39-56` (`rows.length`), `src/db/schema/notifications |
| NOTIF-002 | Дунд | Q-60-ын нэгдсэн замаас зөрсөн газрууд: `await notify`, тойрсон шууд insert, чатын @mention | `src/server/actions/tasks.ts:936,1064` (`await notify`); `src/server/actions/badges-auto.t |
| NOTIF-003 | Дунд | `notify` алдааг чимээгүй залгиж, олон хүнд N insert + N actor query | `src/lib/notify.ts:5-46` (`catch {}` `:44-46`; `body` функц бүрд actor `select` `:23-30`) |
| ORG-003 | Дунд | Cross-org лавлагаа баталгаажуулалтгүй (parent, unit type, position, orgUnit) | `org-units.ts:158,229` (`unitTypeId` create/update), `:230` (`parentId` update — create-д |
| ORG-004 | Дунд | `setPrimaryAssignment` / `addAssignment` атомик биш: буруу `assignmentId` үед хэрэглэгч үндсэн томилгоогүй болно | `src/server/actions/assignments.ts:146-175` (clear `:158-162`, set `:165-169`), `:92-118` |
| ORG-005 | Дунд | Байгууллага/хэрэглэгч үүсгэх урсгал транзакцгүй; org-admin өөрийн байгууллагыг идэвхгүй болгож чадна | `src/server/actions/organizations.ts:~121-135` (create: 5 дараалсан insert/seed), `:175` ( |
| ORG-006 | Дунд | `deletePosition` зөвхөн `user_org_units`-ийг шалгадаг; HR томилгоо, хурлын target, ээлжийн тохиргоо чимээгүй өөрчлөгдөнө | `src/server/actions/positions.ts:~264-305` (шалгалт `:286-300`); FK: `employee-employment. |
| ORG-007 | Дунд | SEC-002/SEC-003-ын үндсэн шалтгаан кодод: админ хуудсууд `requirePermission` ба `guard()`-гүй | `src/app/(app)/(guarded)/units/types/page.tsx:23-29` (зөвхөн `requireSession` + `getUnitTy |
| PLAT-002 | Дунд | Аватар/логоны upload-д төрөл/хэмжээ/өргөтгөл шалгалт байхгүй; `ext` нь `file.name`-аас (public хавтаст) | `src/server/actions/users.ts:221-224,409-412`, `organizations.ts:111-114,194-197`, `src/li |
| PLAT-003 | Дунд | `collectDescendantUnitIds(orgId, rootIds)` нь `"use server"` файлаас export хийгдсэн, шалгалтгүй (SEC-001-ийн ижил анги) | `src/server/actions/tasks.ts:45-64` |
| PLAT-004 | Дунд | `(app)/layout` render бүрд 11 query + 4 "check*" бичилт; тэдгээр нь SEC-001-ийн client-callable функцүүд | `src/app/(app)/layout.tsx:55-67`, `src/db/index.ts:11-15` (`max: 20`) |
| PLAT-005 | Дунд | Security header байхгүй; HTTP-ээр, cookie-нэр proxy-д hardcode | `next.config.ts:1-13`, `docker-compose.yml:39-40`, `DEPLOYMENT.md:7`, `src/proxy.ts:14` |
| PLAT-006 | Дунд | `dark:` variant OS-ийн `prefers-color-scheme`-ээр ажиллана, theme нь `.dark` class-аар | `src/app/globals.css` (`@custom-variant dark` байхгүй), `src/app/layout.tsx:22-24` (`attri |
| PLAT-007 | Дунд | `formatDate/formatDateTime` хоёр газар; цагийн бүсийн (Q-50) нэг helper байхгүй | `src/lib/utils.ts:9,20` vs `src/lib/utils/format.ts:7,46`; `src/server/actions/audit.ts:6- |
