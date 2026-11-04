# Модуль: announcements (Зарлал, чиглүүлэлт, уншсан тэмдэглэл, файл)

Код өөрчлөөгүй, зөвхөн уншсан. Богино нэр: `A/` = `src/app/(app)/(guarded)/announcements/`, `act` = `src/server/actions/announcements.ts`.

## 1. Зорилго
Эрх бүхий хэрэглэгч (`announcement:manage`) байгууллагын зарлал нийтэлж, хүлээн авагчийг (бүгд / нэгж / тодорхой ажилтан) чиглүүлнэ. Хүлээн авагч харж, уншсан тэмдэглэгдэж, 5 төрлийн reaction дарна; нийтэлсэн/менежер уншсан-уншаагүй жагсаалт, reaction дэлгэрэнгүйг харна. Нэг файл хавсаргаж, шинэ зарлалд in-app мэдэгдэл явна.

## 2. Үйлдлүүд
- Зарлал үзэх (жагсаалт: pinned + бусад, уншаагүй тэмдэг/тоо), дэлгэрэнгүй (автомат "уншсан").
- Нийтлэх / засах / архивлах ("устгах") / pin toggle (author эсвэл manage).
- Хүлээн авагч: `all` / `units` (олон нэгж) / `users` (олон хүн); ач холбогдол normal|important|urgent; дуусах огноо; pin; 1 файл (PDF/JPG/PNG/WebP/DOC/DOCX, 10MB).
- Reaction: like/dislike/heart/angry/thinking, 1 хүнд 1 reaction (toggle/switch).
- Уншсан байдал + reaction задаргаа (author/manage).
- Удирдах хуудас (`/announcements/manage`): жагсаалт + уншсан тоо.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Нийтлэх = `announcement:manage` (action + `/new` хуудас `guard`) | `act:143`, `A/new/page.tsx:7` |
| 2 | Org изоляц: бүх query `announcements.organization_id = orgId` (session-ээс) | `act:336, 424, 499, 524, 558, 653, 680, 832, 880, 954, 1070, 1124` |
| 3 | Хүлээн авагч харах нөхцөл: `all` ЭСВЭЛ `units` ба хэрэглэгч тухайн нэгжид `user_org_units`-д ЭСВЭЛ `users` ба `announcement_targets.user_id`; эс архивласан, `expires_at` NULL эсвэл > now | `act:334-354` |
| 4 | Нэг зарлалыг үзэх: manage эрхтэн аудитори/хугацааны шүүлтүүргүй, author өөрийнхөө зарлалыг (аудиториас үл хамааран); бусад шүүлттэй | `act:426-436` |
| 5 | Хүчинтэй зорилтот ID: `units` бол нэгж нь тухайн org-ийнх; `users` бол org-ийн идэвхтэй хэрэглэгч; олдохгүй бол алдаа | `act:178-208, 719-749` |
| 6 | Create/Update-ийн targets: зарлал + targets нэг `db.transaction`; update дээр targets бүгдийг устгаад дахин оруулна | `act:210-237, 751-779` |
| 7 | Validation (Zod): title 1..500, content>=1 (дээд хязгааргүй), audience/priority enum, targetIds uuid[], isPinned bool, `expiresAt` дурын string, `attachmentUrl` дурын string | `src/lib/validators/announcements.ts:5-12` |
| 8 | Уншсан: `UNIQUE(announcement_id,user_id)` + `onConflictDoNothing`; дэлгэрэнгүй хуудас нээхэд автоматаар | `schema:75`, `act:528-531`, `A/[id]/page.tsx:44` |
| 9 | Хүлээн авагчийн тоо = `resolveRecipientIds` (одоогийн идэвхтэй хэрэглэгчид); `readPct = round(read/total*100)`, total=0 бол 0 (0-д хуваахаас хамгаалсан) | `act:86-129, 579-581, 619` |
| 10 | Reaction: зөвхөн жинхэнэ хүлээн авагч (manage bypass байхгүй) — `isAudienceMember`; `UNIQUE(announcement,user)`; ижил төрөл дахин дарвал устгана, өөр бол солино; tx дотор | `act:920-967, 994-1042`, `schema:87` |
| 11 | Reaction задаргаа: author эсвэл manage | `act:1128` |
| 12 | Мэдэгдэл: үүсгэхэд бүх хүлээн авагчид (author өөрөө `notify`-д алгасагдана); засахад зөвхөн **шинээр** хүлээн авагч болсон хүмүүст | `act:250-264, 795-810`, `lib/notify.ts:17` |
| 13 | Файл upload (тусдаа action): manage, 10MB, MIME whitelist (клиентийн `file.type`), `announcements/<orgId>/<uuid>.<ext>`; устгах: угтвар + `..` хориг + org таарах | `announcement-file-upload.ts:8-18, 27-43, 46-63` |
| 14 | Архив = soft delete (`is_archived`), UI-д "Устгах"; сэргээх боломжгүй | `act:842-845`, `AnnouncementActions.tsx:79-101` |
| 15 | Audit: created/updated/archived (pin toggle audit-гүй) | `act:239-249, 781-790, 847-855` |

## 4. Төлөвийн шилжилт
Албан ёсны статус талбар байхгүй. Үр дүнтэй төлөв: **идэвхтэй** → (expires_at өнгөрвөл) **дууссан** (автомат, lazy, filter-ээр) → **архивлагдсан** (author/manage, буцаахгүй) `act:842`. Pin: `is_pinned` toggle (author/manage) `act:889-893`.

## 5. Файлууд
- **Хуудас**: `A/page.tsx`, `A/[id]/page.tsx`, `A/[id]/edit/page.tsx`, `A/new/page.tsx`, `A/manage/page.tsx`.
- **Компонент** (`A/_components/`): AnnouncementActions, AnnouncementCard, AnnouncementFileUpload, AnnouncementReactionsBar, AudienceSelector, EditAnnouncementForm, NewAnnouncementForm, ReactionDetailsSection (server), ReadStatusSection (server).
- **Action**: `server/actions/announcements.ts`, `server/actions/announcement-file-upload.ts`.
- **Validator**: `lib/validators/announcements.ts`. **Schema**: `db/schema/announcements.ts`.
- **Гадаад**: `lib/rbac/index.ts`, `lib/notify.ts`, `lib/audit`, `lib/storage/*`, `app/uploads/[...path]/route.ts` (татах), `app/(app)/layout.tsx:63` + `components/layout/sidebar.tsx:70,250` (уншаагүй badge), `scripts/seed.ts:121,255` + `lib/default-roles.ts:16` (эрх), `next.config.*` (bodySizeLimit 6mb).

## 6. Өгөгдлийн хүснэгтүүд (`db/schema/announcements.ts`)
| Хүснэгт | Гол багана | FK / unique | org_id |
|---|---|---|---|
| announcements | title(500), content(text), audience_type, priority, is_pinned, is_archived, expires_at, attachment_url(text), author_id | org→cascade; author→users **cascade** | Тийм |
| announcement_targets | announcement_id, org_unit_id?, user_id? | ann→cascade; unit→cascade; user→cascade; unique/CHECK **байхгүй** | Үгүй |
| announcement_reads | announcement_id, user_id, read_at | UNIQUE(ann,user); cascade | Үгүй |
| announcement_reactions | announcement_id, user_id, reaction_type(20), created_at | UNIQUE(ann,user); cascade | Үгүй |

Тэмдэглэл: `audience_type`/`priority`/`reaction_type` varchar (DB CHECK байхгүй). Author устгагдвал (users DELETE) бүх зарлал cascade-аар устна (`:47`). Index байхгүй (`organization_id`, targets).

## 7. Server action
| Нэр | Зорилго | Эрх | org | tx | revalidate |
|---|---|---|---|---|---|
| `createAnnouncement` | нийтлэх + notify | manage | тийм | тийм (insert+targets) | `/announcements` |
| `getMyAnnouncements` | миний харах зарлал | session | тийм | — | — |
| `getAnnouncementById` | дэлгэрэнгүй | session (+manage/author bypass) | тийм | — | — |
| `getUnreadAnnouncementCount` | badge (layout бүр дээр) | session | тийм | — | — |
| `markAnnouncementRead` | уншсан | session (**аудитори шалгахгүй**) | тийм | — | 2 path |
| `getAnnouncementReadStatus` | уншсан/уншаагүй | author/manage | тийм | — | — |
| `listManagedAnnouncements` | manage жагсаалт | manage | тийм | — | — |
| `updateAnnouncement` | засах | author/manage | тийм | тийм | 3 path |
| `archiveAnnouncement`, `togglePin` | | author/manage | тийм | үгүй | 3 path |
| `checkCanReact`, `toggleReaction`, `getReactionSummary`, `getReactionDetails` | reaction | audience / session / session / author/manage | тийм | toggle: тийм | `/announcements/[id]` |
| `getAnnouncementFormData` | нэгж/хэрэглэгчийн сонголт | **зөвхөн session** | тийм | — | — |
| `uploadAnnouncementFile`, `deleteAnnouncementFile` | файл | manage | тийм | — | — |

## 8. Background / SSE / lazy
Байхгүй. Хугацаа дуусалт нь query дахь `expires_at > now` шүүлтээр (lazy). Мэдэгдэл in-app, SSE биш.

## 9. Мэдэгдэл
- Үүсгэх: `type "announcement"`, "Шинэ зарлал", `${actor}: ${title}`, link `/announcements/<id>` — бүх хүлээн авагчид (`act:250-264`).
- Засах: `type "announcement_updated"` — шинээр нэмэгдсэн хүлээн авагчид л (`act:795-810`).
- Pin/archive/reaction-д мэдэгдэл байхгүй. Бүгд `void` (fire-and-forget) ✓; гэхдээ `notify` бүрт `body` функц тул хүлээн авагч бүрт нэмэлт actor SELECT (N+1) `lib/notify.ts:20-28`.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin (`announcement:manage`) | HR/удирдлага | энгийн ажилтан | Author (manage авсан, дараа нь хасагдсан) |
|---|---|---|---|---|---|
| Харах (өөрийн аудитори) | тийм | тийм | тийм | тийм | тийм |
| Нийтлэх | тийм | тийм | зөвхөн manage эрхтэй | үгүй | үгүй |
| Засах/архив/pin | тийм | бүгдийг | зөвхөн manage бол | үгүй | **өөрийнхийг тийм** (`requireAuthorOrManage act:132`) |
| Уншсан/reaction задаргаа | тийм | тийм | manage бол | үгүй | өөрийнхийг |
| Reaction дарах | зөвхөн аудитори | зөвхөн аудитори | ижил | ижил | ижил |
| Удирдах хуудас | тийм | тийм | manage бол | үгүй | үгүй |

`announcement:manage` нь default org-admin дүрд (`default-roles.ts:16`) байна. Нэгжийн удирдлагад тусгайлан scoped эрх (`announcement:manage:unit`) байхгүй.

## 11. Хэрэглэгчийн урсгалууд
1. **Нийтлэх**: `/announcements/new` (guard) → `NewAnnouncementForm` (`AnnouncementFileUpload` нь файлыг **шууд** `uploadAnnouncementFile`-аар хуулж URL авна) → `fd.attachmentUrl` → `createAnnouncement` → Zod → нэгж/хүн баталгаажуулалт → tx insert → audit → notify → redirect `/announcements`. **Анхаар: `createAnnouncement` `attachmentUrl`-ийг уншдаггүй (доор №1).**
2. **Унших**: карт дээр дарах → `/announcements/[id]` → `getAnnouncementById` (шүүлт) → `markAnnouncementRead` (render дунд) → reaction summary.
3. **Засах**: `/[id]/edit` (author/manage) → форм → `updateAnnouncement` (attachmentUrl клиентээс) → targets шинэчлэл → шинэ хүлээн авагчид notify.
4. **Файл солих**: 🗑 дарвал `deleteAnnouncementFile` физик файлыг **шууд** устгана (форм хадгалахаас өмнө).

## 12. Хуудаснууд
| Route | Зорилго | Харагдах | Орох зам |
|---|---|---|---|
| `/announcements` | Миний зарлалууд (pinned + бусад) | нэвтэрсэн бүх хэрэглэгч; "Удирдах"/"Үүсгэх" товч зөвхөн manage | sidebar "Зарлал" + уншаагүй badge (`sidebar.tsx:70,250`) |
| `/announcements/[id]` | дэлгэрэнгүй, reaction, (author/manage) уншсан+reaction | аудитори/author/manage | карт, мэдэгдлийн link |
| `/announcements/new` | нийтлэх | manage | товч |
| `/announcements/[id]/edit` | засах | author/manage (`redirect /forbidden`) | дэлгэрэнгүй дэх "Засах", manage |
| `/announcements/manage` | бүгдийн жагсаалт (mobile карт + хүснэгт) | manage | товч |

## 13. Бусад модультай хамаарал
`notifications` (notify), `audit`, `org-structure` (units/user_org_units аудитори), `users`, `storage` + `/uploads` route (татах: org-level), layout/sidebar (badge), `rbac` (`announcement:manage`), `feed` (зарлал ба feed тусдаа; badges модулийн feed зарлалтай андуурах хэрэггүй).

## 14. Хэрэгжилтийн байдал
Нийтлэх/засах/архив/pin/reaction/уншсан тэмдэглэл **ажиллана**. **Ажиллахгүй**: шинэ зарлалд файл хавсаргах (№1). Дутуу: архивлагдсан зарлал үзэх/сэргээх UI, нэгжийн шатлалын (child unit) дагуу чиглүүлэх, хугацаа дуусахад tz зөв, файлын серверийн төрөл шалгалт, хэвлэлтэнд schedule (нийтлэх огноо) байхгүй.

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Байршил | Тайлбар / давтах зам |
|---|---|---|---|
| 1 | **Ноцтой** (функц эвдэрсэн) | `act:146-165` vs `A/_components/NewAnnouncementForm.tsx:47`, `AnnouncementFileUpload.tsx:29-36` | Шинэ зарлал форм файлыг `uploadAnnouncementFile`-аар хуулж, `attachmentUrl` FormData талбараар илгээнэ. Харин `createAnnouncement` **`attachmentFile` (File)** л уншиж `attachmentUrl`-ийг үл тоомсорлоно (`raw.attachmentUrl` = локал хувьсагч, `null`). Үр дүн: хавсралт **хадгалагдахгүй**, файл `private/uploads/announcements/...`-д өнчин үлдэнэ. Давтах: /announcements/new → файл хавсаргах → Нийтлэх → дэлгэрэнгүйд хавсралтгүй. (Edit зам `attachmentUrl` уншдаг тул ажиллана.) |
| 2 | **Ноцтой→Дунд** | `act:704, 716, 761`, `validators/announcements.ts:11` | `updateAnnouncement` нь клиентийн `attachmentUrl`-ийг **ямар ч шалгалтгүй** (zod: дурын string) DB-д бичнэ. manage/author дурын URL (гадаад линк, өөр org-ийн/өөр модулийн `/uploads/...` зам, `javascript:` (React 19 блоклоно)) тавьж, бүх хүлээн авагчид "хавсралт" болгон `target=_blank` линкээр харуулна (`A/[id]/page.tsx:118-126`) — фишинг/урлаж оруулсан зам. Засвар: `/uploads/announcements/<orgId>/` угтвар + файл оршин байх шалгалт. |
| 3 | **Дунд** | `act:147-154` | `createAnnouncement` дотор (хэрэв ашиглагдвал) `attachmentFile`-ийг **төрөл/өргөтгөл/magic шалгахгүй** (зөвхөн 10MB) хадгална — upload action-ны whitelist-ээс тойрно; мөн Zod-оос өмнө хадгалж (validation амжилтгүй бол өнчин файл). |
| 4 | Дунд | `announcement-file-upload.ts:27-43` | Төрөл нь зөвхөн клиентийн `file.type` (`ALLOWED_TYPES`); өргөтгөл/magic bytes шалгахгүй (chat-upload-тай харьцуулахад сул). Хадгалах өргөтгөл `file.name`-ээс (`local.ts:40`) — `.html` нэртэй, `application/pdf` гэж зарласан файл `.html` болж хадгалагдана (татахад `/uploads` route `octet-stream` өгдөг тул шууд ажиллахгүй, `nosniff` байхгүй). |
| 5 | Дунд | `announcement-file-upload.ts:46-63`, `AnnouncementFileUpload.tsx:39-45` | `deleteAnnouncementFile`: org-ийн **дурын** `announcements/<org>/...` файлыг manage эрхтэн устгаж чадна (аль зарлалд холбоотойг шалгахгүй); UI дээр 🗑 дарахад форм хадгалагдахаас өмнө физикээр устах → "Буцах" дарвал зарлал үхсэн холбоосыг үргэлжлүүлнэ. |
| 6 | Дунд | `act:221, 760`; `EditAnnouncementForm.tsx:34-37` | `expiresAt` нь `type="date"` ("2026-11-04") → `new Date("2026-11-04")` = UTC 00:00 = UTC+8 08:00. Зарлал "дуусах огноо"-ныхоо өдрийн 08:00-д алга болно (өдрийн төгсгөл биш). Мөн зөв огноо эсэхийг шалгахгүй (invalid → DB алдаа → `err.message` харагдана). Edit-д `toISOString().split("T")[0]` UTC хөрвүүлэлт. |
| 7 | Дунд | `act:516-537` | `markAnnouncementRead` аудитори/архив/хугацаа шалгахгүй (зөвхөн org) — аудиторид ороогүй хүн/менежер/author нээхэд `announcement_reads` мөр үүснэ. `listManagedAnnouncements.readCount` (`act:647`) бүх read-ийг тоолдог тул "Уншсан" тоо аудиторигүй хүмүүсийг оруулж **хэтрүүлж** болно, мөн дэлгэрэнгүйн `readCount/total`-той зөрнө. |
| 8 | Дунд | `A/[id]/page.tsx:44`, `act:532-533` | Server Component **render дундаа** DB бичилт (`markAnnouncementRead`) + `revalidatePath` дуудна. Next нь render-д `revalidatePath`-г зөвшөөрдөггүй (алдаа шиддэг; `try/catch` залгиж байна) — тиймээс бичилт орно, revalidate нөлөөлөхгүй байж болно; prefetch/дахин render-д давхар бичих. Шалгах боломжгүй (runtime тест хийгээгүй). |
| 9 | Дунд | `act:456-512` | `getUnreadAnnouncementCount` нь бүх уншаагүй мөрийг татаад `rows.length` — `COUNT(*)` биш; мөн **layout бүх хуудасны ачаалалд** дуудагдана (`layout.tsx:63`). Зарлал өсөх тусам хүнд. |
| 10 | Дунд | `act:99-112, 293-302` | `units` аудитори зөвхөн сонгосон нэгжид шууд харьяалагдах хүмүүс (`user_org_units`); **доод нэгж (шатлал) орохгүй**; `users` эрхтэй хоёр нэгжид давхар харьяалагдвал `selectDistinct` OK. Мөн `units` ба `targetIds=[]` бол (`act:179`) шалгалт алгасагдаж, **хэний ч харахгүй зарлал** үүснэ (all-д бус); "дор хаяж 1 target" шаардлага алга. |
| 11 | Дунд | `act:268-270, 813-816, 1046-1048, 861-862, 900-901` | `catch`-д `err.message` шууд хэрэглэгчид (DB/Postgres алдааны текст, англи) харуулна — мэдээлэл алдагдал + монгол бус UI текст. |
| 12 | Дунд | `act:1153-1177` | `getAnnouncementFormData` нь `requireSession` л (manage биш): аль ч ажилтан org-ийн бүх нэгж + бүх идэвхтэй хүний нэрийн жагсаалтыг server action-аар татаж болно (`"use server"` экспорт = нийтэд дуудагдах endpoint). Бага мэдээлэл боловч эрхийн шалгалтын зөрүү. |
| 13 | Бага | `act:132-135, 686, 840, 887` | Author-ийн эрх `announcement:manage` хасагдсан ч өөрийн зарлалыг засах/архив/pin хийх, reaction задаргаа харах боломжтой хэвээр (`requireAuthorOrManage`). |
| 14 | Бага | `act:1052-1110` | `getReactionSummary` аудитори/хугацаа шалгахгүй (org л) — аудиторид ороогүй хүн ч зарлалын reaction тоог унших боломжтой (ID мэдвэл). `getReactionDetails` архивласан зарлалыг ч буцаана (`:1124`) ба AuthError-ийг шиддэг (ReactionDetailsSection-д боловсруулагдаагүй). |
| 15 | Бага | `act:250-264` | Мэдэгдэл нь tx-ийн гадна, `Promise.all` бүх хүлээн авагчид зэрэг (хязгааргүй concurrency); 200 хэрэглэгчид 400 query (actor lookup). Үүсгэсэн хүн (`author`) өөрөө хүлээн авагч бол мэдэгдэл авахгүй (OK). |
| 16 | Бага | `act:847-858, 889-893` | `togglePin` audit-гүй; архив буцаахгүй, архивласан зарлал харагдах/сэргээх UI байхгүй; confirm текст "Уг үйлдлийг буцааж болохгүй" (UI-тай нийцнэ). |
| 17 | Бага (конвенц) | `A/[id]/page.tsx:97-107`, `A/manage/page.tsx:22`, `AnnouncementCard.tsx:75-77`, `ReadStatusSection.tsx:55-57` | Огноо `Intl.DateTimeFormat("mn-MN")` inline — `lib/utils/format.ts` (`formatDate/formatDateTime`) заавал шаардлагыг зөрчсөн; format "yyyy-MM-dd" биш (`2026 оны 11-р сарын 4`), server TZ-ээс хамаарна. |
| 18 | Бага (UI) | `AnnouncementActions.tsx:79` | Өөрийн confirm modal (`ConfirmDialog` shared биш): role/aria-modal/Escape/focus trap байхгүй; `bg-black/40` шууд өнгө. Toast "Зарлал устгагдлаа" нь архив. |
| 19 | Бага (UI) | `AudienceSelector.tsx:45-51` | Custom multiselect нь `role="button"` дотор `<button>` (nested interactive), listbox/`aria-expanded` байхгүй, гаднаас дарж хаахгүй; нэгж сонгох жагсаалт шатлалгүй (нэрээр). |
| 20 | Бага | `EditAnnouncementForm.tsx:39, 54` | Edit-д файл `null`-аар болгоход `attachmentUrl` талбар огт илгээгдэхгүй (зөв: сервер null болгоно), гэвч `Хадгалах`-гүй гарсан тохиолдолд (№5) зөрүү. |
| 21 | Бага | `schema:60-65` | `announcement_targets`-д CHECK(unit XOR user), unique(ann,unit/user), index байхгүй → давхар мөр, том org-д удаан subquery (`getMyAnnouncements` 3 EXISTS). |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/announcements/[id]/edit/page.tsx
- [x] src/app/(app)/(guarded)/announcements/[id]/page.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/AnnouncementActions.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/AnnouncementCard.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/AnnouncementFileUpload.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/AnnouncementReactionsBar.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/AudienceSelector.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/EditAnnouncementForm.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/NewAnnouncementForm.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/ReactionDetailsSection.tsx
- [x] src/app/(app)/(guarded)/announcements/_components/ReadStatusSection.tsx
- [x] src/app/(app)/(guarded)/announcements/manage/page.tsx
- [x] src/app/(app)/(guarded)/announcements/new/page.tsx
- [x] src/app/(app)/(guarded)/announcements/page.tsx
- [x] src/db/schema/announcements.ts
- [x] src/lib/validators/announcements.ts
- [x] src/server/actions/announcement-file-upload.ts
- [x] src/server/actions/announcements.ts

Гадаад (унших): `src/lib/notify.ts`, `src/app/uploads/[...path]/route.ts`, `src/lib/storage/{index,local}.ts`, `src/lib/default-roles.ts`, `scripts/seed.ts` (эрхийн мөр), `src/app/(app)/layout.tsx` (хэсэг), `components/layout/sidebar.tsx` (grep).
