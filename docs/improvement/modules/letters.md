# Модуль: letters (Албан захидал)

Нотолгоо: бүх `файл:мөр` нь `D:\taskflow` дотор. Код өөрчлөөгүй.

## 1. Зорилго
Байгууллагын доторх ажилтнууд хоорондоо албан захидал (HTML агуулгатай, гарчигтай) илгээж, хүлээн авагч бүрийн уншсан эсэхийг мөшгиж, хүлээн авагч тус бүртэй 1:1 хариу (thread) солилцох модуль. Хүлээн авагчийг хүнээр / албан тушаалаар / нэгжээр сонгоно; илгээх үед хүн болгон задалж `letter_recipients`-д хадгална.

## 2. Үйлдлүүд
- Захидал бичиж илгээх (гарчиг, rich text агуулга, зураг оруулах, хүлээн авагч сонгох) — `NewLetterForm.tsx:36`
- Ирсэн / илгээсэн жагсаалт, хайлт, уншсан/уншаагүй шүүлт, "Цааш ачаалах" — `LettersListClient.tsx:112-163`
- Захидал нээх (хүлээн авагч нээхэд автоматаар "уншсан" тэмдэглэгдэнэ) — `letters.ts:621-631`
- Илгээгч: хүлээн авагч бүрийн уншсан огноо, % харах — `LetterRecipientsSection.tsx`
- Хүлээн авагч илгээгчид хариу бичих; илгээгч thread бүрт хариулах — `LetterReplySection.tsx`
- Илгээсэн жагсаалтад хүлээн авагчдын нэрийн modal — `LettersListClient.tsx:64-109`
- Засах / устгах / ноорог / хадгалах: **байхгүй** (илгээсэн нь эцсийн).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Илгээхэд `requireSession` + `getSessionOrgId`; тусгай permission шаардахгүй (дурын нэвтэрсэн ажилтан бичнэ) | `letters.ts:147-148` |
| 2 | Zod: subject 1..500, body ≥1 тэмдэгт (дээд хязгааргүй), targetType ∈ users/positions/units, targetIds uuid[] ≥1 (дээд хязгааргүй) | `validators/letters.ts:13-18` |
| 3 | Хүлээн авагчийг зөвхөн өөрийн org + `is_active=true` хэрэглэгчээс задална (user / position→user_org_units / unit→user_org_units) | `letters.ts:84-135` |
| 4 | Хүлээн авагч 0 бол алдаа | `letters.ts:162-164` |
| 5 | Давхардал: Set-ээр userId dedupe; DB-д UNIQUE(letter_id,user_id) | `letters.ts:166-171`, `schema/letters.ts:33` |
| 6 | Хүн/нэгж/албан тушаалаар илгээхэд тухайн үеийн snapshot (хожим нэгж солигдсон ч хүлээн авагч хэвээр); `target_type` хадгалагдана | `letters.ts:185-192` |
| 7 | letters + recipients + attachments нэг `db.transaction` | `letters.ts:173-209` |
| 8 | Илгээгч өөрөө хүлээн авагчид орсон бол notify хийхгүй | `letters.ts:225` |
| 9 | Хариу: trim, хоосон бол алдаа, >50000 тэмдэгт бол алдаа | `letters.ts:257-263` |
| 10 | Хариу бичих эрх: илгээгч (thread-recipient заавал заана, тухайн захидлын хүлээн авагч байх ёстой) эсвэл хүлээн авагч (зөвхөн өөрийн thread) | `letters.ts:273-305` |
| 11 | Харах эрх: илгээгч эсвэл хүлээн авагч; бусад org-ийн хүн ч "Захидал харах эрхгүй" | `letters.ts:607-619` |
| 12 | Хүлээн авагч зөвхөн өөрийн thread-ийн хариуг харна; илгээгч бүгдийг | `letters.ts:678-686` |
| 13 | Хүлээн авагчдын жагсаалт (+уншсан огноо) зөвхөн илгээгчид | `letters.ts:639-652` |
| 14 | Уншсан %: `round(read/total*100)`, total=0 үед 0 (0-д хуваахаас хамгаалсан) | `LetterRecipientsSection.tsx:19` |
| 15 | Агуулга харуулахад `sanitizeHtml` (DOMPurify, allow-list tag/style) | `RichTextContent.tsx`, `lib/sanitize.ts` |
| 16 | Зураг upload: ≤5MB, MIME jpeg/png/webp/gif, magic bytes шалгана | `letter-image-upload.ts:7-43` |
| 17 | Жагсаалтын pagination: бүх мөрийг DB-ээс уншаад санах ойд `slice(offset, offset+limit)` | `letters.ts:494-495`, `570-571` |
| 18 | "Ирсэн" tab-д миний илгээсэн, хариу ирсэн захидлууд `isReplyThread` гэж нэмэгдэнэ; дахин давтагдвал `seen`-ээр нэгтгэнэ | `letters.ts:388-406`, `485-492` |

## 4. Төлөвийн шилжилт
`letters.status` багана (`varchar default 'sent'`) байгаа боловч зөвхөн `"sent"` бичигддэг (`letters.ts:181`); өөр төлөв, шилжилт **байхгүй** (ноорог, цуцлах, архив ч үгүй). Хүлээн авагч түвшинд `read_at` NULL → timestamp (нэг чиглэлтэй, `isNull(readAt)` шалгалттай, `letters.ts:629`).

## 5. Файлууд
- Routes: `src/app/(app)/(guarded)/letters/page.tsx`, `letters/new/page.tsx`, `letters/[id]/page.tsx`
- Components: `letters/_components/{LettersListClient,NewLetterForm,LetterRecipientSelector,LetterRecipientsSection,LetterReplySection}.tsx`
- Actions: `src/server/actions/letters.ts`, `src/server/actions/letter-image-upload.ts`
- Validator: `src/lib/validators/letters.ts`
- Schema: `src/db/schema/letters.ts`
- Холбогдох гадаад: `src/lib/storage/{index,local}.ts`, `src/app/uploads/[...path]/route.ts`, `src/lib/sanitize.ts`, `src/components/shared/{RichTextContent,RichTextEditor}.tsx`, `src/lib/rbac/index.ts`, `src/lib/notify.ts`, `src/components/layout/sidebar.tsx:72,252`, `next.config.*:7-8`

## 6. Өгөгдлийн хүснэгтүүд (`schema/letters.ts`)
| Хүснэгт | Гол багана | FK / cascade | Unique | org_id |
|---|---|---|---|---|
| `letters` | subject varchar(500), body text, status, sent_at | organization CASCADE, sender→users CASCADE | — | тийм |
| `letter_recipients` | letter_id, user_id, read_at, target_type(user/position/unit) | letter CASCADE, user CASCADE, org CASCADE | (letter_id,user_id) | тийм |
| `letter_attachments` | file_url text, file_name, file_type, file_size varchar | letter CASCADE | — | тийм |
| `letter_replies` | letter_id, thread_recipient_id, sender_id, body | letter/user CASCADE | — | тийм |
Индекс алга (`letter_recipients.user_id`, `letters.sender_id`, `letter_replies.letter_id` дээр) — Бага.

## 7. Server action / API route
| Action | Эрх | Org шүүлт | Транзакц | Revalidate |
|---|---|---|---|---|
| `sendLetter` (`letters.ts:139`) | session | `orgId`-оор recipients, insert | тийм | `/letters` |
| `sendLetterReply` (`:248`) | session + илгээгч/хүлээн авагч | letters, recipients шүүнэ; **insert өөрөө tx-гүй** (нэг statement) | — | `/letters/{id}` |
| `getReceivedLetters` (`:355`) | session | recipients, replies-д org шүүнэ; `countRows` (`:413-417`) org шүүлтгүй (letter_id-аар) | — | — |
| `getSentLetters` (`:500`) | session | тийм; `recipientRows` (`:530-540`) org шүүлтгүй (letter_id нь өөрийн org-ийнх тул хор хөнөөлгүй) | — | — |
| `getLetterById` (`:576`) | илгээгч/хүлээн авагч | тийм | — | — (read_at update хийсэн ч revalidate үгүй) |
| `getUnreadLetterCount` (`:725`) | session | тийм | — | — |
| `getLetterFormData` (`:747`) | session (requireSession-г org авсны ДАРАА) | users/positions/units org шүүнэ | — | — |
| `uploadLetterImage` (`letter-image-upload.ts:30`) | session | зам `letters/{orgId}` | — | — |
API route тусдаа байхгүй; файл `/uploads/letters/{orgId}/...` (`app/uploads/[...path]/route.ts:15`) route-оор үйлчилнэ.

## 8. Background / SSE / lazy
Байхгүй.

## 9. Мэдэгдэл
- Шинэ захидал → хүлээн авагч бүрт (өөрөөс бусад), type `letter`, link `/letters/{id}`, `void Promise.all(...)` fire-and-forget — `letters.ts:223-237`. Body нь `(actorLabel)=>` callback (actor нэр орно).
- Хариу → илгээгч хариулбал thread-recipient-д (`:320-330`); хүлээн авагч хариулбал илгээгчид (`:331-343`).
- Audit log `letter.sent` — `letters.ts:211-221` (хариуд audit байхгүй).
- Sidebar-ын уншаагүй тоо: `sidebar.tsx:252`.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR / нэгжийн удирдлага | Энгийн ажилтан |
|---|---|---|---|---|
| Захидал бичих/илгээх | тийм | тийм | тийм | тийм (permission шаардахгүй) |
| Ирсэн/илгээсэн жагсаалт | өөрийнх | өөрийнх | өөрийнх | өөрийнх |
| Бусдын захидал харах | **үгүй** (org-admin ч гэсэн; зөвхөн sender/recipient) | үгүй | үгүй | үгүй |
| Хариу бичих | sender/recipient бол | ижил | ижил | ижил |
| Устгах/засах | байхгүй | байхгүй | байхгүй | байхгүй |
Sidebar-д permission заагаагүй (`sidebar.tsx:72`), хуудас бүр зөвхөн `requireSession`.

## 11. Хэрэглэгчийн урсгалууд
1. **Илгээх**: `/letters/new` → `getLetterFormData` (org-ийн идэвхтэй хүн, албан тушаал, нэгж) → хэрэглэгч гарчиг, хүлээн авагчийн төрөл (users/positions/units) + multi-select, агуулга → "Илгээх" → `sendLetter` → Zod → recipients задлах → tx (letters, recipients, attachments) → audit + notify → `/letters/{id}` руу redirect. Алдаа: `fieldErrors` (subject/targetIds/body) inline.
2. **Унших**: `/letters` → жагсаалт → `/letters/{id}` → `getLetterById` → эрх шалгах → `read_at` тавих → body (sanitize хийж) + хавсралт + хариу.
3. **Хариулах (хүлээн авагч)**: `RecipientView` → `sendLetterReply(letterId, body)` → `threadRecipientId = session.user.id` → insert → илгээгчид notify → `router.refresh()`.
4. **Хариулах (илгээгч)**: `SenderView` thread бүрийн form → `sendLetterReply(letterId, body, threadRecipientId)`; thread зөвхөн өмнө нь хариу ирсэн хүнтэй харагдана (`LetterReplySection.tsx:134-169`), өөрөөр хэлбэл илгээгч хариу өгөөгүй хүнд "өөрөө эхлэж" хариу бичих UI байхгүй.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Орох зам |
|---|---|---|---|---|
| `/letters` | Ирсэн/илгээсэн жагсаалт | `getReceivedLetters/getSentLetters/getUnreadLetterCount` (`page.tsx:12-16`) | tab, хайлт, шүүлт, load more | Sidebar "Албан захидал" |
| `/letters/new` | Шинэ захидал | `getLetterFormData` | илгээх | "Захидал бичих" товч |
| `/letters/[id]` | Захидлын дэлгэрэнгүй | `getLetterById` (`[id]/page.tsx:16`) | хариу, уншсан статистик | Жагсаалт, notification link |
Бүгд `(guarded)` layout доор. Алдаа үед `notFound()` (эрхгүй ч мөн 404 болно, `[id]/page.tsx:18`).

## 13. Бусад модультай хамаарал
`notifications` (`notify`), `audit` (`writeAuditLog`), `rbac` (session/org), `users`/`user_org_units`/`org_units`/`positions` (recipients задлах), `storage` (private upload), `sidebar` (уншаагүй тоо), RichTextEditor/RichTextContent/sanitize (shared).

## 14. Хэрэгжилтийн байдал
- Илгээх/унших/хариу/уншсан мөшгилт: **бүрэн ажиллана**.
- Хавсралт (`letter_attachments`): **дутуу/орхигдсон** — `sendLetter` `attachments` параметр авч DB-д хадгалдаг (`letters.ts:144,194-206`), `[id]/page.tsx:54-72` харуулдаг, гэвч `NewLetterForm` `attachments` дамжуулдаггүй (`NewLetterForm.tsx:36`) ба letters-д файл upload action байхгүй (зөвхөн зураг, `letter-image-upload.ts`). Өөрөөр хэлбэл UI-аас хавсралт үүсэхгүй; харин action-г шууд дуудвал Ноцтой эрсдэл (§15-1).
- Ноорог/засах/устгах/архивлах/тэмдэглэгээ (star): байхгүй.
- `LetterRecipientSelector`-ийн `typeError` prop ашиглагдаагүй.

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Асуудал | Байршил | Давтах зам |
|---|---|---|---|---|
| 1 | **Ноцтой** | `sendLetter` `attachments` (`fileUrl/fileName/fileType/fileSize`) -ийг Zod-оор **огт шалгахгүй**, `fileUrl` prefix шалгахгүйгээр DB-д бичнэ. Хүлээн авагчид `<a href={att.fileUrl}>` болж харагдана → ямар ч гадаад/phishing URL (эсвэл `javascript:`; React 19 блоклох боловч нотлоогүй) оруулж болно. Мөн өөр org-ийн файлын `/uploads/...` URL-г хавсаргаж болно (харин /uploads route org-ийг шалгадаг тул татагдахгүй). | `letters.ts:144,194-206`; `[id]/page.tsx:59-68`; `validators/letters.ts` (attachments талбар алга) | Нэвтэрсэн хэрэглэгч server action-г шууд дуудаж `attachments:[{fileUrl:"https://evil"...}]` илгээнэ |
| 2 | Дунд | Захидлын зураг `/uploads/letters/{orgId}/uuid.ext` нь org-ийн **ямар ч** нэвтэрсэн хэрэглэгчид нээлттэй (захидлын хүлээн авагч эсэхийг шалгахгүй). UUID таамаглашгүй ч нууц захидлын зураг URL-аар дамжин задрах боломжтой. Зөвхөн org-level хамгаалалт. | `app/uploads/[...path]/route.ts:92-110` | Хүлээн авагч бус org-ийн хэрэглэгч URL-ийг мэдвэл татна |
| 3 | Дунд | Upload-ийн өргөтгөл `file.name`-ээс (хэрэглэгчийн), MIME/magic bytes-аас бус: PNG-ийн magic bytes бүхий `a.html` нь `uuid.html` болж хадгалагдана. /uploads route `EXT_MIME`-д байхгүй өргөтгөлийг `application/octet-stream` болгодог тул шууд render болохгүй ч `X-Content-Type-Options: nosniff`/`Content-Disposition` header **байхгүй**. Path traversal: өргөтгөл `.`-оор split хийгддэг тул `..` агуулж чадахгүй (аюулгүй), харин `\`, `/` агуулсан өргөтгөл бичилт ENOENT/serve 400 болно. | `lib/storage/local.ts:21-23`; `uploads/[...path]/route.ts:118-131` | `file.name="x.html"`, `type=image/png`, PNG header-тэй файл |
| 4 | Дунд | Upload action нь 5MB зургийг `file.arrayBuffer()`-аар бүтнээр санах ойд ачаалдаг; Next server action `bodySizeLimit: 6mb` (`next.config:7-8`) нь дээд хязгаар болно. Rate limit байхгүй (дурын хэрэглэгч хязгааргүй зураг хуулж диск дүүргэнэ, устгах/цэвэрлэх механизмгүй — захидал илгээгдээгүй ч зураг орхигдоно). | `letter-image-upload.ts:30-49`; `local.ts:30-34` | Давтан upload |
| 5 | Дунд | Pagination нь бүх мөрийг татаад санах ойд `slice` хийдэг; мөн `countRows`, `recipientRows` бүх захидлын id-аар `ANY(ARRAY[...])` (олон мянган id үед хүнд). 200 хэрэглэгчийн хэмжээнд хүлээцтэй, өсөхөд эрсдэл. | `letters.ts:366-386,409-418,494-495,523-540,570` | Олон захидалтай хэрэглэгч |
| 6 | Дунд | `getLetterById` render үед DB бичдэг (read_at). Next prefetch/bot-ийн GET-ээр "уншсан" болж болно; `revalidatePath` дуудаагүй тул sidebar/жагсаалтын unread тоо шууд шинэчлэгдэхгүй. | `letters.ts:621-631` | Захидал нээгээд буцахад тоо хэвээр |
| 7 | Дунд | `body`-д урт хязгааргүй (sendLetter), хүлээн авагчийн тоонд хязгааргүй (`targetIds` max алга): нэг үйлдлээр бүх org-д олон мянган notify/insert; `sendLetterReply`-д 50000 хязгаар бий харин илгээхэд байхгүй. `bodyHTML` нь sanitize хийгдэхгүйгээр хадгалагдаж, зөвхөн render-д цэвэрлэгдэнэ (Бага, RichTextContent-ээр л харуулдаг тул хүлээн зөвшөөрөгдөх; өөр газар (email, export) ашиглавал эрсдэл). | `validators/letters.ts:13-18`; `letters.ts:261` | Урт агуулга / олон хүлээн авагч |
| 8 | Дунд | Эрх шалгалт зөвхөн session: org-admin ч гэсэн, HR ч гэсэн хяналтын эрхгүй; ямар ч ажилтан бүх org-д (users → "Тодорхой ажилтнууд" эсвэл бүх нэгж) албан захидал массаар илгээж чадна (permission, нэгжийн хязгаар байхгүй). `CLAUDE.md` "requirePermission() every action" дүрэмтэй зөрчилдөнө. | `letters.ts:147-148`; `sidebar.tsx:72` | Энгийн ажилтан "Нэгжээр" → бүх нэгжийг сонгоно |
| 9 | Дунд | `sendLetterReply` нь илгээгч → ямар ч хүлээн авагчид хариу бичихийг зөвшөөрдөг ч UI зөвхөн хариу ирсэн thread дээр л зөвшөөрнө; хүлээн авагч ↔ илгээгч хариу бичих үед илгээгч идэвхгүй (is_active=false) болсон эсэхийг шалгахгүй. Нэг зүйл: хариуны insert-г тусад нь tx-гүй хийдэг, нэг statement тул асуудалгүй. | `letters.ts:292-316`; `LetterReplySection.tsx:162-169` | — |
| 10 | Бага | Захидал/хариу устгах, засах, тэмдэглэх боломжгүй — буруу хүнд илгээсэн захидлыг буцаах арга алга. | — | — |
| 11 | Бага | `getLetterFormData` дотор `getSessionOrgId()` (дотроо requireSession) дуудахаас өмнө; өөр алдаа биш боловч нэвтрээгүй үед AuthError шидэж (try/catch үгүй) хуудас 500 болно. | `letters.ts:752-753` | Session дууссан үед `/letters/new` |
| 12 | Бага | Шууд өнгө/inline style: `bg-black/40` modal overlay, `bg-green-500` progress, `bg-green-100 text-green-700 dark:` (dark зөв), `bg-amber-100 dark:...`, `style={{width}}` (динамик хувь, зөвшөөрөгдөх). Зөвхөн `bg-black/40` ба `bg-green-500` (dark-гүй, хэдий ч theme-д мэдрэлгүй) | `LettersListClient.tsx:75`; `LetterRecipientsSection.tsx:67,82` | — |
| 13 | Бага | `getReceivedLetters` нэр: `${lastName.charAt(0)}.${firstName}` — firstName хоосон/lastName хоосон үед `charAt(0)` хоосон, `"."`-тэй нэр гарна; `nameInitial` regex нь кирилл Ү/Ө-г зөв ч Латин бусад үсэгт (жишээ нь гадаад) "?" болгоно. | `letters.ts:459,447,774` | — |
| 14 | Бага | Идэвхгүй/ажлаас гарсан хүлээн авагч (`is_active=false`) -д `employee profile` статус (`on_leave`, `terminated`) шалгахгүй — requests модулийн `activeProfileFilter`-тэй зөрүүтэй. | `letters.ts:94-134` vs `service-requests.ts:123` | Чөлөөтэй ажилтанд захидал илгээх |
| 15 | Бага | Нэгж/албан тушаал сонгоход `org_units.is_active` зөвхөн сонголтод шүүгдэнэ; албан тушаалаар задлахад `positions.organization_id` шалгагдахгүй (user org-оор шүүгддэг тул үр дүнд нөлөөгүй). Мөн албан тушаалын сонголтод `sortOrder` ашигладаг. | `letters.ts:108-120` | — |
| 16 | Бага | `uploadLetterImage` бүх алдааг "Зураг хуулахад алдаа гарлаа" болгож залгидаг; RichTextEditor `result.ok` false үед хэрэглэгчид мэдэгдэхгүй (чимээгүй алдаа). | `letter-image-upload.ts:46-48`; `RichTextEditor.tsx:333-336` | Том зураг upload хийх |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/letters/[id]/page.tsx
- [x] src/app/(app)/(guarded)/letters/_components/LetterRecipientSelector.tsx
- [x] src/app/(app)/(guarded)/letters/_components/LetterRecipientsSection.tsx
- [x] src/app/(app)/(guarded)/letters/_components/LetterReplySection.tsx
- [x] src/app/(app)/(guarded)/letters/_components/LettersListClient.tsx
- [x] src/app/(app)/(guarded)/letters/_components/NewLetterForm.tsx
- [x] src/app/(app)/(guarded)/letters/new/page.tsx
- [x] src/app/(app)/(guarded)/letters/page.tsx
- [x] src/db/schema/letters.ts
- [x] src/lib/validators/letters.ts
- [x] src/server/actions/letter-image-upload.ts
- [x] src/server/actions/letters.ts

Холбогдох гадаад (бүтэн унших): `src/app/uploads/[...path]/route.ts`, `src/lib/storage/{index,local,types}.ts`, `src/components/shared/RichTextContent.tsx`; хэсэгчлэн (grep): `src/lib/sanitize.ts`, `src/components/shared/RichTextEditor.tsx`, `src/lib/rbac/index.ts`, `src/components/layout/sidebar.tsx`, `src/lib/notify.ts`, `next.config.*`.
