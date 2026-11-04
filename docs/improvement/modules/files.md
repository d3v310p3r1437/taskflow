# Модуль: files (Файлын сан)

## 1. Зорилго
Байгууллагын баримт бичгийг хавтасны шатлалаар (дээд тал нь 3 түвшин) хадгалах дотоод файлын сан. `files:manage` эрхтэй хэрэглэгч хавтас үүсгэж, файл хуулж, хавтас бүрт нэгж / албан тушаал / ажилтанд харах эрх (folder_shares) тохируулна. Энгийн ажилтан зөвхөн өөрт нь хуваалцсан (эсвэл эцэг хавтсаар өвлөгдсөн) хавтас, файлыг харж, татаж авна. Файл `private/uploads/repository/{orgId}/` дотор хадгалагдаж, зөвхөн эрх шалгадаг `/api/files/{id}/download` замаар үйлчлэгдэнэ.

## 2. Үйлдлүүд
- Хавтас үзэх (root / дэд), breadcrumb-аар шилжих
- Нэрээр хайх (хавтас + файл, бүх түвшинд)
- Файл урьдчилан харах (зураг, видео, PDF шинэ табд, docx → HTML, xlsx → эхний 100 мөр)
- Файл татах
- (files:manage) Хавтас үүсгэх, файл хуулах (≤50MB, ижил нэртэй бол дарж бичнэ)
- (files:manage + үүсгэгч өөрөө) Хавтас/файлын нэр солих, зөөх, устгах (хоосон эсвэл cascade), хавтсанд хандалт тохируулах

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| R1 | Хавтасны дээд гүн `MAX_DEPTH = 3` | `src/server/actions/file-repository.ts:22` |
| R2 | Файлын дээд хэмжээ 50MB (сервер) | `file-repository.ts:23`, `:736-738`; клиент `upload-file-dialog.tsx:9-10,34-38` |
| R3 | Хориглосон өргөтгөл (denylist): html, htm, svg, xml, xhtml, js, jsx, ts, tsx, mjs, cjs, php, py, rb, pl, sh, bat, cmd, ps1, exe, dll | `file-repository.ts:26-30`, шалгалт `:753-756` |
| R4 | Файлын нэр цэвэрлэх: `/ \` болон `..` хасах, `\w . - кирилл монгол бичиг зай`-аас бусдыг `_` болгох | `file-repository.ts:747-751` |
| R5 | Нэг хавтсанд ижил нэртэй файл байвал шинэ мөр үүсгэхгүй, хуучин файлыг дарж бичнэ (хуучин storage файлыг устгана) | `file-repository.ts:758-794` |
| R6 | Хавтас үүсгэхэд эцэг хавтас нь `depth >= 3` бол татгалзана | `file-repository.ts:529-535` (`getFolderDepth` `:204-226`) |
| R7 | Зөөх үед: өөр рүүгээ зөөхгүй, өөрийн дэд мод руу зөөхгүй (cycle guard), зөөсний дараах хамгийн гүн ≤3 | `file-repository.ts:1062-1064`, `:1095-1106`, `:1132-1140` |
| R8 | Хандалтын загвар: хамгийн ойрын share-тэй өвөг хавтсыг олж (inheritance), user/position/unit (unit → дэд нэгжүүд багтана) таарвал харна; share огт байхгүй бол **fail-closed** (зөвхөн manager) | `file-repository.ts:117-158`; download route `route.ts:44-109` (хуулбар) |
| R9 | `files:manage` (эсвэл `*`) эрхтэй хүн бүх хавтас, файлыг shares-аас үл хамааран харна/татна | `file-repository.ts:235`, `route.ts:147-149` |
| R10 | Нэр солих / зөөх / устгах / хандалт тохируулах = зөвхөн үүсгэгч (`createdBy`/`uploadedBy === session.user.id`). Org-admin, super-admin ч бусдынхыг өөрчилж чадахгүй | `file-repository.ts:583, 608, 670, 851, 914, 988, 1072, 1193` |
| R11 | Энгийн устгал (`deleteFolder`) дотор дэд хавтас/файл байвал татгалзана; UI агуулгатай бол cascade руу шилжүүлнэ | `file-repository.ts:610-626`; `files-explorer.tsx:132-157` |
| R12 | Cascade устгал: DB устгалт `db.transaction`, storage цэвэрлэгээ дараа нь fire-and-forget, зөвхөн `repository/{orgId}/` prefix-тэй key | `file-repository.ts:992-1011` |
| R13 | Share target бүр тухайн org-д харьяалагдаж буйг шалгана; хуучин shares-ийг устгаад шинээр оруулах нь транзакцид | `file-repository.ts:673-704` |
| R14 | Файл зөвхөн хавтас дотор байна (root-д файл хуулах боломжгүй; зөөхөд хавтас заавал) | `file-repository.ts:735`, validator `src/lib/validators/files.ts:37-40`; UI `move-dialog.tsx:125` |
| R15 | Download: fileUrl `/uploads/repository/{orgId}/`-ээр эхлэх ёстой; `inline=1` зөвхөн INLINE_TYPES (зураг, pdf, видео) үед inline, бусад үед `attachment` | `route.ts:111-115, 155-168` |
| R16 | `/uploads/repository/...` шууд замаар татахыг 403-аар хаадаг (folder-share шалгалтыг тойрохгүй) | `src/app/uploads/[...path]/route.ts` (гадаад файл, "repository" prefix шалгалт) |
| R17 | Аудит лог: folder.created/deleted/cascade_deleted/moved/shares_updated, file.uploaded/overwritten/deleted/moved/downloaded | `file-repository.ts:543, 630, 706, 785, 810, 927, 1013, 1156, 1211`; `route.ts:173-182` |
| R18 | Хайлт `ilike '%q%'`, үр дүнг хавтас эхэнд, дараа нь нэрээр эрэмбэлнэ; non-manager-т canViewFolder шүүлт | `file-repository.ts:1241-1321` |
| R19 | Docx preview HTML-ийг `sanitizeHtml`-ээр цэвэрлэж байж `dangerouslySetInnerHTML` | `file-preview-dialog.tsx:73, 159-161` |

## 4. Төлөвийн шилжилт
Төлөвийн машин байхгүй (файл/хавтас нь status баганагүй).

## 5. Файлууд
- **routes:** `src/app/(app)/(guarded)/files/page.tsx`, `src/app/(app)/(guarded)/files/[folderId]/page.tsx`
- **components:** `files/_components/files-explorer.tsx`, `create-folder-dialog.tsx`, `upload-file-dialog.tsx`, `rename-dialog.tsx`, `move-dialog.tsx`, `folder-shares-dialog.tsx`, `file-preview-dialog.tsx`
- **API route:** `src/app/api/files/[fileId]/download/route.ts`
- **actions:** `src/server/actions/file-repository.ts`
- **validators:** `src/lib/validators/files.ts`
- **schema:** `src/db/schema/files.ts`
- Холбогдох гадаад файл: `src/lib/storage/index.ts`, `src/lib/storage/local.ts`, `src/app/uploads/[...path]/route.ts`, `src/lib/rbac/index.ts`, `src/lib/audit.ts`, `src/lib/sanitize.ts`, `next.config.ts`, `scripts/seed.ts:135,262`, `src/components/layout/sidebar.tsx:108`

## 6. Өгөгдлийн хүснэгтүүд (`src/db/schema/files.ts`)
| Хүснэгт | Гол багана | FK / cascade | Unique | org_id |
|---|---|---|---|---|
| `folders` | id, parent_id (self, **FK байхгүй** `:10`), name(255), created_by | organization_id → organizations CASCADE; created_by → users SET NULL | байхгүй (нэр давхардаж болно) | Тийм |
| `folder_shares` | folder_id, target_type(varchar 20: user/position/unit), target_id (uuid, **FK байхгүй** — полиморф) | folder_id → folders CASCADE; organization_id CASCADE | (folder_id, target_type, target_id) `:33` | Тийм |
| `repository_files` | folder_id, name(255), file_url, file_type(100, клиентээс ирсэн MIME), file_size(int bytes), uploaded_by | folder_id → folders CASCADE; uploaded_by → users SET NULL | байхгүй (folder_id+name unique биш) | Тийм |

## 7. Server action / API route
| Нэр | Зорилго | Эрх | org шүүлт | Транзакц | revalidate |
|---|---|---|---|---|---|
| `getFolderContents(folderId?)` `:230` | хавтасны агуулга | requireSession; manager бол бүгд, бусад canViewFolder | Тийм | – | – |
| `getFolderPath` `:411` | breadcrumb | **зөвхөн session/org** (view эрх шалгахгүй) | Тийм | – | – |
| `getFolderShares` `:439` | share тохиргоо унших | getMyPermissions files:manage (үгүй бол []) | Тийм | – | – |
| `getFolderFormData` `:467` | нэгж/тушаал/хэрэглэгчийн жагсаалт | requirePermission files:manage | Тийм | – | – |
| `createFolder` `:505` | хавтас үүсгэх | files:manage | Тийм | Үгүй (1 insert) | /files |
| `renameFolder` `:561` | нэр солих | files:manage + үүсгэгч | Тийм | – | /files |
| `deleteFolder` `:597` | хоосон хавтас устгах | files:manage + үүсгэгч | Тийм | Үгүй (count→delete) | /files |
| `setFolderShares` `:648` | хандалт тохируулах | files:manage + үүсгэгч | Тийм, target бүрийг шалгана | Тийм `:689` | /files |
| `uploadRepositoryFile(FormData)` `:726` | файл хуулах/дарж бичих | files:manage (хавтасны эзэн шалгахгүй) | Тийм | **Үгүй** (storage + DB) | /files |
| `renameFile` `:829` | файлын нэр | files:manage + uploader | Тийм | – | /files |
| `deleteRepositoryFile` `:903` | файл устгах | files:manage + uploader | Тийм | – | /files |
| `countFolderContentsRecursive` `:948` | cascade баталгаажуулах тоо | files:manage | Тийм | – | – |
| `deleteFolderCascade` `:977` | рекурсив устгал | files:manage + үүсгэгч (зөвхөн root хавтас) | Тийм | Тийм `:992` | /files |
| `getFolderTree` `:1032` | зөөх dialog-ийн мод | files:manage | Тийм | – | – |
| `moveFolder` `:1050` | хавтас зөөх | files:manage + үүсгэгч | Тийм | Үгүй | /files |
| `moveFile` `:1175` | файл зөөх | files:manage + uploader | Тийм | Үгүй | /files |
| `searchFiles` `:1230` | хайлт | requireSession + canViewFolder | Тийм | – | – |
| `GET /api/files/[fileId]/download` | татах / inline | session; manager эсвэл canUserViewFolder | Тийм (DB-ээс orgId) | – | – |

## 8. Background / SSE / lazy check
Байхгүй.

## 9. Мэдэгдэл
`notify` дуудлага байхгүй (файл хуулах, хуваалцахад хэнд ч мэдэгдэл очихгүй). Зөвхөн `writeAuditLog` (R17).

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin (`*`) | org-admin (`files:manage` seed `:262`) | HR | Нэгжийн удирдлага | Энгийн ажилтан |
|---|---|---|---|---|---|
| /files цэс харах | ✓ | ✓ | ✓ | ✓ | ✓ (sidebar-д permission заагаагүй `sidebar.tsx:108`) |
| Бүх хавтас/файл харах, татах | ✓ | ✓ | хуваалцсан бол | хуваалцсан бол | хуваалцсан бол |
| Хавтас үүсгэх, файл хуулах | ✓ | ✓ | ✗ | ✗ | ✗ |
| Бусдын хуулсан ижил нэртэй файлыг дарж бичих | ✓ | ✓ | ✗ | ✗ | ✗ |
| Нэр солих/зөөх/устгах/хандалт тохируулах | зөвхөн өөрийн үүсгэсэн | зөвхөн өөрийн үүсгэсэн | ✗ | ✗ | ✗ |

`files:manage` нь HR, нэгжийн удирдлагын default role-д байхгүй (`scripts/seed.ts:243-275`).

## 11. Хэрэглэгчийн урсгалууд
**Файл хуулах:** хавтас нээх → "Файл хуулах" (`files-explorer.tsx:257-265`, зөвхөн хавтас дотор) → dialog клиент 50MB шалгана → FormData(file, folderId) → `uploadRepositoryFile` → files:manage → хэмжээ/хавтас/нэр/өргөтгөл шалгах → ижил нэр хайх → `privateStorage.uploadFile` (`repository/{orgId}/{uuid}.{ext}`) → update эсвэл insert → audit → revalidate → toast.

**Хандалт тохируулах:** өөрийн хавтасны Users icon → `getFolderFormData` + `getFolderShares` → MultiSelect (нэгж/тушаал/ажилтан) → `setFolderShares` → эзэн шалгах → target-уудыг org-д шалгах → транзакцаар солих → audit.

**Ажилтан татах:** /files → `getFolderContents` canViewFolder шүүлттэй → хавтас → файл → Download (`/api/files/{id}/download`) → route session → orgId DB-ээс → файл org-д → эрх (manager эсвэл canUserViewFolder) → prefix шалгах → fs.readFile → attachment.

**Cascade устгал:** Trash → `countFolderContentsRecursive` → хоосон бол `deleteFolder`, үгүй бол тоо харуулсан ConfirmDialog → `deleteFolderCascade` → DB транзакц → storage fire-and-forget.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/files` | root хавтаснууд | root хавтаснууд (файл байхгүй) | хайх, (manager) хавтас үүсгэх | бүх нэвтэрсэн хэрэглэгч | Sidebar "Файлын сан" |
| `/files/[folderId]` | хавтасны агуулга | дэд хавтас, файл, breadcrumb, owner badge, share label | дээрх бүгд + upload/preview/download/rename/move/delete/share | харах эрхтэй; эрхгүй бол /forbidden, олдохгүй бол 404 (`[folderId]/page.tsx:17-31`) | хавтас дарах, хайлт, breadcrumb |

## 13. Бусад модультай хамаарал
- org_units / positions / users / user_org_units — хандалтын шийдвэр (unit дэд мод, тушаал).
- `src/lib/storage` (private storage), `src/app/uploads/[...path]` (repository prefix хаалт).
- audit_logs модуль (`audit:read`).
- Мэдэгдэл, бусад модулийн attachment-тай холбоогүй (тусдаа `repository_files`).

## 14. Хэрэгжилтийн байдал
- Хавтас CRUD, shares, зөөх, хайх, preview, download — **бүрэн**.
- 6MB-аас том файл хуулах — **ажиллахгүй байх магадлалтай** (I1).
- Мэдэгдэл, хувилбарын түүх (overwrite үед хуучин файл устна), хогийн сав — **орхисон**.
- Manager-ийн бусдын хавтсыг удирдах (эзэн гарсан тохиолдолд) — **орхисон** (I3).

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Байршил | Асуудал | Давтах зам |
|---|---|---|---|---|
| I1 | **Ноцтой** (функц) | `next.config.ts` `serverActions.bodySizeLimit: "6mb"` vs `file-repository.ts:23`, `upload-file-dialog.tsx:9` | UI, сервер 50MB гэж зарладаг ч Server Action body хязгаар 6MB тул ~6MB-аас дээш файл framework түвшинд унана. `startTransition` доторх `await uploadRepositoryFile` throw хийвэл `result` ирэхгүй, алдааны мессеж харагдахгүй (`upload-file-dialog.tsx:54-64`). | 10MB PDF хуулах |
| I2 | Дунд | `file-repository.ts:758-794` | Ижил нэртэй файл байвал uploader-ээс үл хамааран **дурын files:manage хэрэглэгч бусдын файлыг дарж бичнэ**, `uploadedBy` хуучин хэвээр. "Зөвхөн хуулсан хүн устгана" дүрмийг (R10) тойрч, агуулгыг нь солих боломж. Хуучин файл устгагдаж буцаах боломжгүй. | A хэрэглэгч `report.pdf` хуулна; B (manager) ижил нэртэйг хуулна → A-гийн файл солигдоно |
| I3 | Дунд | `file-repository.ts:583, 608, 670, 988, 1072`; schema `files.ts:12,48` (`onDelete: set null`) | Эзэмшигч хэрэглэгч устгагдвал `createdBy = NULL` → хэн ч (super-admin ч) нэр солих/устгах/хандалт өөрчлөх боломжгүй өнчин хавтас. Ажилтан ажлаас гарвал хавтасны хандалтыг засах зам байхгүй. | Хавтас үүсгэсэн хэрэглэгчийг устгах/идэвхгүй болгох |
| I4 | Дунд | `file-repository.ts:770-782` | Транзакцгүй олон алхам: (a) storage-д бичээд DB insert/update амжилтгүй бол өнчин файл; (b) overwrite-д хуучин файлыг `void deleteFile` хийсний **дараа** DB update — update унавал DB эвдэрсэн зам руу заана. Мөн ижил нэр шалгалт → insert хооронд race: (folder_id, name) unique байхгүй тул зэрэг хуулалтад давхар мөр. | Зэрэгцээ 2 upload ижил нэрээр |
| I5 | Дунд (аюулгүй байдал) | `file-repository.ts:26-30, 753`; `route.ts:164, 184-191` | MIME нь клиентийн `file.type` (`:781, 803`) — magic bytes шалгалтгүй; өргөтгөлийн шалгалт **denylist** (svgz, shtml, mht, hta, vbs, jar, msi, scr г.м. орхигдсон). Download хариунд `X-Content-Type-Options: nosniff` байхгүй. Inline зөвхөн INLINE_TYPES-д (`route.ts:111-115`) тул шууд XSS эрсдэл бага, гэхдээ HTML агуулгатай файлыг `image/png` гэж хуурамч type-тай илгээвэл inline үйлчлэгдэнэ (браузер content-type-ийг дагах тул ихэвчлэн render хийхгүй ч nosniff байх ёстой). Allowlist + magic bytes санал болгоно. | curl-ээр `file.type` хуурамчаар илгээх |
| I6 | Дунд | `file-repository.ts:829-863` | `renameFile` нь нэрийг цэвэрлэхгүй, BLOCKED_EXTENSIONS шалгахгүй → `x.pdf`-г `x.html`/`x.exe` болгож болно; хавтсанд ижил нэр давхардлыг шалгахгүй (дараа нь R5 overwrite аль мөрийг онохыг тодорхойгүй болгоно). | Файлын нэрийг `evil.html` болгох |
| I7 | Бага (аюулгүй байдал) | `src/lib/storage/local.ts` `uploadFile` | Storage дахь өргөтгөл нь цэвэрлээгүй `file.name`-ээс авдаг (repository цэвэрлэсэн `safeName` биш). `split(".")` учир `..` орох боломжгүй тул traversal эрсдэл бага, гэхдээ `/`, `\` агуулсан ext (`a.x/y`) дискэн дээр хүлээгдээгүй зам үүсгэх оролдлого → алдаа. Өргөтгөлийг whitelist/regex-ээр шүүх. | `name="a.pdf\\x"` |
| I8 | Бага | `route.ts:155-161` | fileUrl prefix-ийг шалгадаг ч `..` агуулсан эсэх, `path.resolve` нь base dir дотор байгаа эсэхийг шалгадаггүй. fileUrl серверээс үүсдэг тул одоогоор ашиглагдах зам алга (defense-in-depth). | – |
| I9 | Бага | `route.ts:171` | 50MB хүртэл файлыг бүтнээр `fs.readFile`-ээр санах ойд ачаалдаг (stream биш); 200 хэрэглэгчийн зэрэг татахад санах ойн ачаалал. Range/stream дэмжлэггүй тул видео seek ажиллахгүй байж магадгүй. | Том видео preview |
| I10 | Бага | `route.ts:25-42, 44-109` | `resolveUserPermissions` + `canUserViewFolder` нь action файлын логикийн хуулбар (DRY зөрчил) — нэг талд засвар орвол хандалтын зөрүү үүснэ. | – |
| I11 | Бага | `file-repository.ts:411-437` | `getFolderPath` view эрх шалгадаггүй; мөн `searchFiles` `buildLocationLabel` (`:1270-1282`) харах эрхгүй өвөг хавтасны нэрийг задлана (share дэд хавтсанд л тохируулсан үед). | Дэд хавтсанд л share-тэй ажилтан хайлт хийх |
| I12 | Бага | `file-repository.ts:1241` | `ilike`-ийн `%`, `_` escape хийгдээгүй (`%` бичихэд бүгд таарна) — зөвхөн өөрийн харах эрхтэй зүйлс тул аюулгүй, UX-ийн асуудал. | "%" хайх |
| I13 | Бага | `file-repository.ts:867-901` | `collectFolderContentsRecursively` BFS visited set-гүй — parent_id FK/constraint байхгүй (`files.ts:10`) тул өгөгдөлд cycle үүсвэл хязгааргүй давталт. | Гараар cycle оруулах |
| I14 | Бага | `file-repository.ts:307-309` | Share label-ийн нэр татах query (`orgUnits`, `positions`, `users` by id) org шүүлтгүй (id-ууд нь org-шүүлттэй folder_shares-аас ирдэг тул бодит эрсдэл бага). | – |
| I15 | Бага (UX/a11y) | `files-explorer.tsx:591, 770` | Татах/харах/цэсийн товчнууд `opacity-0 group-hover:opacity-100` — touch төхөөрөмж, keyboard фокус дээр харагдахгүй. `cascadeLoading` бүх мөрөнд нэг state (`:109, 334`). | Утсаар файлын сан нээх |
| I16 | Бага (UI текст) | `files-explorer.tsx:324` "Targeting"; `folder-shares-dialog.tsx:202, 239` "files:manage", "target"; `file-repository.ts:714` "targeting" | Монгол бус UI текст. | – |
| I17 | Бага (өнгө) | `upload-file-dialog.tsx:77`, `create-folder-dialog.tsx:50`, `rename-dialog.tsx:50`, `folder-shares-dialog.tsx:175` `bg-black/50`; `file-preview-dialog.tsx:124` `bg-black`; `move-dialog.tsx:172` inline `style` | Token биш шууд өнгө / inline style (overlay-д түгээмэл ч конвенцид харшилна). | – |
| I18 | Бага | `file-repository.ts:673-687` | Share target бүрийг тус тусдаа query-ээр шалгадаг (N query) — олон target-тэй үед удаан. | 100 ажилтан сонгох |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/files/[folderId]/page.tsx
- [x] src/app/(app)/(guarded)/files/_components/create-folder-dialog.tsx
- [x] src/app/(app)/(guarded)/files/_components/file-preview-dialog.tsx
- [x] src/app/(app)/(guarded)/files/_components/files-explorer.tsx
- [x] src/app/(app)/(guarded)/files/_components/folder-shares-dialog.tsx
- [x] src/app/(app)/(guarded)/files/_components/move-dialog.tsx
- [x] src/app/(app)/(guarded)/files/_components/rename-dialog.tsx
- [x] src/app/(app)/(guarded)/files/_components/upload-file-dialog.tsx
- [x] src/app/(app)/(guarded)/files/page.tsx
- [x] src/app/api/files/[fileId]/download/route.ts
- [x] src/db/schema/files.ts
- [x] src/lib/validators/files.ts
- [x] src/server/actions/file-repository.ts
