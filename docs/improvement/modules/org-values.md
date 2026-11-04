# Модуль: org-values (алсын хараа, эрхэм зорилго, үнэт зүйлс)

## 1. Зорилго
Байгууллагын (а) алсын хараа/эрхэм зорилгыг засварлах (`/vision`) — ажилтан нэвтрэх бүрт өдрийн briefing-ээр уншдаг, (б) үнэт зүйлсийн жагсаалтыг тохируулах (`/settings/values`) — feed-ийн магтаал (kudos)-д ашиглагдана.

## 2. Үйлдлүүд
- Vision/Mission засах (rich text) — `vision/page.tsx`, `VisionForm.tsx` → `upsertVision` (`daily-briefing.ts:210-250`, энэ модульд хамаарахгүй файл).
- Үнэт зүйл: нэмэх, засах (нэр, тайлбар, emoji, өнгө), идэвхжүүлэх/хасах, дээш/доош эрэмбэлэх — `ValuesClient.tsx`, `server/actions/org-values.ts`.
- Kudos-д идэвхтэй үнэт зүйл, хүлээн авагчийн жагсаалт: `getActiveOrgValues`, `getOrgActiveUsersForKudos` (`PostComposer.tsx`, `feed.ts:320-352` ашиглана).

## 3. Бизнесийн дүрмүүд
- Vision: `organizations:update` эрх (`getVision` ба `upsertVision` хоёулаа) — `daily-briefing.ts:213,373`; HTML-г `sanitizeHtml`; `onConflictDoUpdate` + `version + 1` (briefing "өөрчлөгдсөн" илрүүлэлт); `vision.updated` audit; `/vision` хуудас `guard()`-ээр forbidden руу.
- `/vision` sidebar-д тусдаа permission-гүй гэдэг нь vision эрх нь `organizations:update` (бусад org тохиргоотой андуурагдана; зориулалтын эрхгүй).
- Values: бичих үйлдэл бүр `requirePermission("values:manage")` + `getSessionOrgId()`; update/reorder `organization_id` шүүнэ, toggle мөрийн org-ийг гараар шалгана — `org-values.ts:138,188,205,232-243,261-269`.
- Zod: name 1–100, description ≤300, icon ≤50, color ≤20 — `:34-39`.
- Шинэ утгын `sortOrder` = одоогийн нийт тоо (идэвхгүйг оролцуулсан) — `:146-159`.
- Reorder: ямар ч id-г шалгахгүй, org-д харьялагдаагүй id нь `where`-д таарахгүй → чимээгүй алгасна; нэг транзакц — `:264-271`.
- Хасах = soft (`is_active`); hard delete байхгүй. Kudos-д идэвхгүй үнэт зүйл татгалзана — `feed.ts:352`.
- `/settings/values` нь `getMyPermissions()`-ээр `values:manage` (эсвэл `*`) шалгаж `/forbidden` руу — `values/page.tsx:7-10`. Үнэт зүйл read action-үүд (`getOrgValues`, `getActiveOrgValues`) эрх шалгахгүй, зөвхөн org-ээр шүүнэ (дурын нэвтэрсэн хэрэглэгч уншина — зориуд, kudos-д хэрэгтэй).
- Хэрэглэгчийн жагсаалт: идэвхтэй, өөрөөс бусад, `activeProfileFilter` — `:89-117`.
- Schema `org_values` (`db/schema/feed.ts:7-24`): индекс `(organization_id, sort_order)`; нэр unique-гүй.

## 4. Төлөвийн шилжилт
Үнэт зүйл: `is_active` true ⇄ false (toggle, `ConfirmDialog`-оор); устгах үйлдэл байхгүй. Vision: `version` өгсөн тутам +1 (төлөв биш, өөрчлөлт илрүүлэх тоолуур).

## 5. Файлууд
- `src/server/actions/org-values.ts` — values CRUD, reorder, kudos-ийн хэрэглэгчдийн жагсаалт.
- `settings/values/page.tsx` + `_components/ValuesClient.tsx` — удирдлагын UI (форм, жагсаалт, ConfirmDialog, EmojiPicker, өнгө).
- `vision/page.tsx` + `_components/VisionForm.tsx` — vision/mission форм (`RichTextEditor` x2). Сервер талын `getVision`/`upsertVision` нь `src/server/actions/daily-briefing.ts` (өөр модуль) дотор.
- Схем: `src/db/schema/feed.ts` (`org_values`), `org_vision` (briefing схем).

## 6. Өгөгдлийн хүснэгтүүд
`org_values(id, organization_id, name, description?, icon?, color?, sort_order, is_active, created_at, updated_at)`; `org_vision(organization_id unique, vision_content, mission_content, version, updated_by, updated_at)` (`vision`-ийг daily-briefing модуль эзэмшинэ).

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `getOrgValues` (`org-values.ts:43`) | бүх үнэт зүйл (идэвхгүйг оролцуулан) | эрх шалгахгүй (зөвхөн нэвтэрсэн, `getSessionOrgId`) | тийм `:57` | — | — |
| `getActiveOrgValues` (`:66`) | идэвхтэйг (kudos) | эрх шалгахгүй | тийм `:80` | — | — |
| `getOrgActiveUsersForKudos` (`:89`) | kudos хүлээн авагч | `requireSession` | тийм `:111` | — | — |
| `createOrgValue` (`:134`) | нэмэх | `values:manage` | тийм (`orgId` session) `:154` | үгүй (count SELECT + INSERT) | `/settings/values` |
| `updateOrgValue` (`:183`) | засах | `values:manage` | тийм `:205` | — | `/settings/values` |
| `toggleOrgValueActive` (`:230`) | идэвхжүүлэх/хасах | `values:manage` | гараар шалгана `:241` | үгүй (SELECT + UPDATE) | `/settings/values` |
| `reorderOrgValues` (`:259`) | эрэмбэ | `values:manage` | тийм `:269` | **тийм** `db.transaction` | `/settings/values` |
| `getVision` (`daily-briefing.ts:372`) | vision унших | `organizations:update` | тийм | — | — |
| `upsertVision` (`daily-briefing.ts:210`) | vision хадгалах | `organizations:update` | тийм | үгүй (нэг upsert) | `/vision` |

Values-ийн write-д audit/notify байхгүй; vision-д `vision.updated` audit.

## 8. Background / lazy check
Байхгүй. Vision-ийн өөрчлөлтийг daily-briefing lazy check (`version` харьцуулалт, `daily-briefing.ts:137`) өөр модулиас ашиглана.

## 9. Мэдэгдэл
Энэ модуль `notify` дууддаггүй (values болон vision-ийн өөрчлөлтөд мэдэгдэл явахгүй). Vision шинэчлэгдвэл ажилтнууд daily-briefing modal-ээр мэдэгдэнэ.

## 10. Эрхийн загвар — үүрэг × эрх
Эх сурвалж: `scripts/seed.ts:86,137,244,264`, `src/lib/default-roles.ts:7,20`.

| Эрх | super-admin | org-admin | HR | Бусад |
|---|---|---|---|---|
| `values:manage` (values CRUD, `/settings/values`) | ✓ (`*`) | ✓ | — | — |
| `organizations:update` (vision унших/хадгалах, `/vision`) | ✓ | ✓ | — | — |
| Үнэт зүйл унших (kudos сонгох) | ✓ | ✓ | ✓ | ✓ (нэвтэрсэн бүгд) |

HR-д эдгээр эрх seed-д байхгүй гэж үзсэн (seed HR жагсаалтыг бүрэн шалгаагүй, `grep` таарсангүй).

## 11. Хэрэглэгчийн урсгалууд
**Үнэт зүйл тохируулах:** `/settings` карт "Үнэт зүйлс" (`values:manage` байвал) → `/settings/values` → "Нэмэх" → форм (нэр, тайлбар, emoji, өнгө) → `createOrgValue` → toast; засах (`updateOrgValue`); идэвхгүй болгох → `ConfirmDialog` → `toggleOrgValueActive`; ▲▼ → optimistic `reorderOrgValues`.

**Kudos-д ашиглах:** `/feed` PostComposer → `getActiveOrgValues` → сонгосон `valueId` → `feed.ts:320-352` (идэвхтэй + өөрийн org шалгана).

**Vision засах:** `/settings` карт "Алсын харааны тохиргоо" (`organizations:update`) → `/vision` → `RichTextEditor` x2 → `upsertVision` → `sanitizeHtml`, version+1, audit → ажилтнууд дараагийн нэвтрэлтэд briefing-ээр харна.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/settings/values` | үнэт зүйлс удирдах | нэр, тайлбар, emoji, өнгө, дараалал, идэвхтэй | нэмэх, засах, идэвхжүүлэх/хасах, эрэмбэлэх | `values:manage` (`/forbidden`) | `/settings` карт |
| `/vision` | алсын хараа/эрхэм зорилго засах | `visionContent`, `missionContent` (HTML) | хадгалах | `organizations:update` (`guard()` → `/forbidden`) | `/settings` карт |

Хоёулаа sidebar-д шууд цэсгүй, `/settings` хуудаснаас. Values-д empty state байгаа эсэхийг бүрэн шалгаагүй; skeleton байхгүй.

## 13. Бусад модультай хамаарал
- **feed:** kudos (`feed_posts.value_id`, `PostComposer`, `feed.ts`).
- **daily-briefing:** vision/mission-ийг нэвтрэх modal-д харуулах, `version`.
- **hr/leave:** `activeProfileFilter` (`getOrgActiveUsersForKudos`).
- **audit:** `vision.updated` (values-д байхгүй). **rbac:** `values:manage`, `organizations:update`.
- Shared: `EmojiPicker`, `ConfirmDialog`, `RichTextEditor`, `formatShortName`.

## 14. Хэрэгжилтийн байдал
- Values CRUD + эрэмбэ + идэвхгүйжүүлэлт — **бүрэн**; hard delete — **зориуд байхгүй**.
- Vision/mission — **бүрэн**, хувилбарын түүх/өмнөх хувилбар — **байхгүй**.
- Values-ийн audit, нэрийн unique, өнгөний валидаци — **байхгүй**.
- Зориулалтын `vision:manage` эрх — **байхгүй** (`organizations:update` ашиглана).

## 15. Анзаарсан асуудлууд
| # | Түвшин | Асуудал | Байршил |
|---|---|---|---|
| 1 | Дунд | Үнэт зүйлийн CRUD-д audit log бичигдэхгүй (vision-д бичигддэг, values-д үгүй); `AUDIT_LABELS`-д ч байхгүй. | `org-values.ts` |
| 2 | Дунд | Бүх catch блок алдааг залгиж, зөвхөн ерөнхий мессеж буцаана — `AuthError` (эрхгүй) ба DB алдаа ялгарахгүй, лог байхгүй. Vision action-д `AuthError` ялгадаг ч values-д үгүй. | `org-values.ts:61,84,127,176,223,252,275` |
| 3 | Дунд | `color` ямар ч 20 тэмдэгтийн string хүлээн авна (hex шалгалтгүй), UI-д `style={{backgroundColor}}`-д шууд орно; project дүрэм "hardcode өнгө хориотой"-той зөрчилдөхгүй (хэрэглэгчийн сонголт) ч CSS injection хязгаартай (`;` оруулж болох) → `/^#[0-9a-f]{6}$/i` regex нэм. Default `#6366f1` нь хатуу кодтой. | `org-values.ts:38`, `ValuesClient.tsx:31` |
| 4 | Дунд | `createOrgValue` sortOrder-ийг count-аар тооцдог (race, давхар нэр/эрэмбэ); advisory lock/`max+1` ба нэрийн unique `(org, lower(name))` байхгүй → давхардсан үнэт зүйл. Create-д нэр давхардал шалгахгүй. | `org-values.ts:146-160` |
| 5 | Бага | `reorderOrgValues` оролтыг Zod-оор шалгахгүй (`orderedIds` uuid[] биш), N өөр UPDATE (N+1); дутуу жагсаалт илгээвэл эрэмбэ эвдэрнэ. Client optimistic reorder алдаанд rollback хийдэггүй (toast л). | `org-values.ts:259-271`, `ValuesClient.tsx:100-120` |
| 6 | Бага | `getOrgValues` `ActionResult` буцаадаг ч page алдаа үед `[]` үзүүлж "хоосон" мэт харагдана (error state байхгүй). | `values/page.tsx:12-13` |
| 7 | Бага | `/vision` болон vision `organizations:update` эрхээр хамгаалагдсан — зориулалтын эрх (`vision:manage`) байхгүй; `settings/page.tsx` дахь карт нь мөн `organizations:update`-ээр шүүгддэг (таарч байна). `getVision` `requirePermission` дээр бүтэлгүй бол throw (guard() барина). | `daily-briefing.ts:213,373` |
| 8 | Бага | Vision: хадгалахад версийн түүх/өмнөх хувилбар хадгалагдахгүй (зөвхөн `version` тоо), урьдчилж харах/хамгийн дээд урт хязгаар `upsertVisionSchema` дээр шалгагдаагүй (энд хараагүй); `sanitizeHtml` итгэх. Өөрчилсөн ч мэдэгдэл (notify) явуулахгүй — briefing-ээр л мэдэгдэнэ. | `VisionForm.tsx`, `daily-briefing.ts:220` |
| 9 | Бага | Үнэт зүйл ашиглагдсан (kudos) байхад устгах боломжгүй, зөвхөн идэвхгүйжүүлэлт — зөв; гэхдээ ашиглалтын тоо/статистик UI-д харагдахгүй. Идэвхгүй болгох нь `ConfirmDialog`-оор баталгаажна (`ValuesClient.tsx:306`) — OK. | `ValuesClient.tsx:9,38` |
| 10 | Мэдээлэл | Mobile: reorder товчлуур (up/down) хүртээмжтэй; drag байхгүй — OK. a11y: emoji picker/color input-д `aria-label` дутуу байж болзошгүй (`<input type=color>` Label-тэй). | `ValuesClient.tsx:140-200` |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/settings/values/_components/ValuesClient.tsx (мөр 1–140 бүрэн, 140–300 хэсэгчлэн grep-ээр)
- [x] src/app/(app)/(guarded)/settings/values/page.tsx
- [x] src/app/(app)/(guarded)/vision/_components/VisionForm.tsx (бүтэц, хэсэгчлэн)
- [x] src/app/(app)/(guarded)/vision/page.tsx
- [x] src/server/actions/org-values.ts

