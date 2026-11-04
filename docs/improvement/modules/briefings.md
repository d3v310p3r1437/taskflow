# Модуль: briefings (Өдөр тутмын танилцуулга + ХАБЭА заавар)

> ТӨЛӨВ: БҮРЭН — жагсаалтын 13 файл бүтнээр уншигдсан.

## 1. Зорилго
Байгууллагын алсын хараа/эрхэм зорилго (org-wide) болон нэгж тус бүрийн ХАБЭА (аюулгүй ажиллагааны) зааврыг ажилтан өдөр бүр нэвтрэхэд модалаар харуулж, "Танилцсан" гэж баталгаажуулна. Удирдлага хэн хэзээ танилцсаныг хувь болон ажилтан × өдрийн матрицаар хянана.

## 2. Үйлдлүүд
- Ажилтан: нэвтрэхэд модал харах, "Танилцсан" дарж өдрийн бүртгэл үүсгэх.
- Эрхтэй хэрэглэгч: org-ийн vision/mission засах (`/vision`, `organizations:update`), нэгж бүрийн ХАБЭА заавар засах (`/safety-briefings`, rich text + зураг), "Танилцсан тайлан" харах (`/briefings/report`, огнооны муж + нэгж шүүлт).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Модал харуулах: vision (vision/mission аль нэг хоосон биш) эсвэл primary нэгжийн заавар хоосон биш бол; хоёулаа хоосон бол харуулахгүй. | `daily-briefing.ts:126-131` |
| 2 | Өнөөдөр ack байхгүй → үргэлж харуулна (өдөр бүр шинээр). Ack байвал зөвхөн `ack.version < одоогийн version` үед дахин харуулна. Ack-д хадгалсан version NULL бол -1 гэж үзнэ. | `:133-144` |
| 3 | Заавар зөвхөн ажилтны **primary** нэгжийнх (`isPrimary=true`, `limit(1)`, эрэмбэгүй); эх нэгж/дэд нэгжийн удамшил байхгүй. | `:86-91,105` |
| 4 | Ack: UNIQUE(user_id, ack_date) → `onConflictDoUpdate` (дахин дарахад version шинэчлэгдэнэ). Version-ыг ack хийх мөчийн (modal-д үзүүлсэн биш) утгаар хадгална. Нэг транзакцад. | `briefings.ts(schema):52`, `daily-briefing.ts:156-200` |
| 5 | "Өнөөдөр" = `formatDate(new Date())` = серверийн локал огноо. Prod Docker `TZ=Asia/Ulaanbaatar` (UTC+8) тул Монголын өдөр зөв. | `daily-briefing.ts:65-67`, `format.ts:7-16`, `Dockerfile:39-45`, `docker-compose.yml:33` |
| 6 | Version нэмэгдэлт атомик: `version = version + 1` (upsert). | `:233,295` |
| 7 | HTML агуулгыг хадгалахаас өмнө `sanitizeHtml` (DOMPurify, tag/style whitelist). Урт: vision ≤50 000, заавар ≤100 000 тэмдэгт. | `:220-221,266`, `validators/briefings.ts:4-12`, `sanitize.ts:4-38` |
| 8 | ХАБЭА засах: `safety:manage` (бүх нэгж) эсвэл `safety:manage:unit` (өөрийн нэгж+дэд, `getUnitScopeIds`); нэгж org-д хамаарахыг шалгана. | `:258-284` |
| 9 | Тайлангийн хамрах хүрээ (тэргүүлэх): `hr:read` → бүх org; `briefing:report:unit` → өөрийн нэгж+дэд; `safety:manage` → `isManager=true` нэгжүүд; бусад → зөвхөн өөрийн мөр. | `:447-470` |
| 10 | Тайлангийн хугацаа: regex `YYYY-MM-DD`, end≥start, ≤90 хоног (UTC-ээр тооцно). | `:386-390,442-445` |
| 11 | Нийт ажилтан = одоогийн идэвхтэй (`profileStatus='active'`, `users.isActive`) ажилтан; өдөр бүрийн хувь = `round(acked/total*100)`, total=0 бол 0. Дундаж = өдрүүдийн хувийн энгийн дундаж. | `:544-612` |
| 12 | Зургийн upload: ≤5MB, MIME ∈ {jpeg,png,webp,gif}; хадгалалт `privateStorage` `briefings/{orgId}`. Эрх: `*`/`organizations:update`/`safety:manage`. | `briefing-image-upload.ts:7-26` |
| 13 | Chart өнгө: ≥80% ногоон, ≥50% шар, бусад улаан. | `DailyRateChart.tsx:23-27` |

## 4. Төлөвийн шилжилт
Байхгүй (versioned контент; төлөвийн машин биш). Ack нь өдөр + version-аар тодорхойлогдоно.

## 5. Файлууд
- **Routes:** `briefings/report/page.tsx`, `briefings/report/loading.tsx`, `safety-briefings/page.tsx`
- **Components:** `BriefingFilters`, `BriefingSummaryCards`, `DailyRateChart`, `EmployeeMatrixTable`, `SafetyBriefingsClient`, `components/shared/DailyBriefingModal.tsx`
- **Actions:** `server/actions/daily-briefing.ts`, `briefing-image-upload.ts`
- **Validators:** `lib/validators/briefings.ts`
- **Schema:** `db/schema/briefings.ts`
- **Холбогдох гадаад:** `app/(app)/layout.tsx:64,164-170` (модал холболт), `lib/sanitize.ts`, `lib/format.ts`, `components/shared/RichTextEditor.tsx:19,333` (upload default), `(guarded)/vision/page.tsx` + `VisionForm.tsx` (vision засвар), `sidebar.tsx:79`, `settings/page.tsx:42-47`, `scripts/seed.ts:122,131-132,256`, `lib/default-roles.ts:17`, `lib/leave-guard.ts:19-20`, `lib/rbac/index.ts:124`

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Баганууд | FK / Unique | org_id |
|---|---|---|---|
| org_vision | vision_content, mission_content, updated_by, version | `organization_id` UNIQUE, org CASCADE | тийм |
| safety_briefings | org_unit_id, content, updated_by, version | `org_unit_id` UNIQUE (нэгж бүрт 1), org_unit CASCADE | тийм |
| briefing_acknowledgments | user_id, org_unit_id?, ack_date (date), vision_version?, briefing_version? | UNIQUE(user_id, ack_date); user CASCADE; unit SET NULL | тийм |

## 7. Server action
| Action | Эрх | Org шүүлт | Тэмдэглэл |
|---|---|---|---|
| getMyBriefing | session | тийм (vision, briefing) | `:79`; ack query-д org шүүлтгүй (user-ээр) |
| acknowledgeBriefing | session | тийм | tx, upsert, **audit/revalidate байхгүй** (`:149`) |
| upsertVision | organizations:update | тийм | Zod+sanitize, audit, revalidate `/vision` (`:211`) |
| upsertSafetyBriefing | safety:manage / safety:manage:unit | тийм + unit scope | audit, revalidate `/safety-briefings` (`:256`) |
| getSafetyBriefings | дээрхтэй ижил | тийм | `:319` |
| getVision | organizations:update | тийм | `:372` |
| getBriefingReport | session (хүрээгээр хязгаарлана) | тийм | `:432`, алдааг `throw` |
| getMyAckHistory | session | тийм | `:637`, **ашиглагддаггүй** |
| uploadBriefingImage | дээрх 3 эрхийн аль нэг | `orgId` зөвхөн замд | `briefing-image-upload.ts:10` |
`db.transaction` зөвхөн `acknowledgeBriefing`-д.

## 8. Background / lazy
Тусдаа job байхгүй. `getMyBriefing` нь `(app)/layout` render бүрт дуудагдана (lazy, `.catch(()=>null)` → алдааг нууна, `layout.tsx:64`). Модал зөвхөн `!quizTakerMode` үед (`layout.tsx:164`).

## 9. Мэдэгдэл
`notify` байхгүй: заавар/vision шинэчлэгдэхэд мэдэгдэл явуулдаггүй (зөвхөн дараагийн нэвтрэлтэд модал). Зөвхөн `writeAuditLog` (vision.updated, safety_briefing.updated); ack аудитгүй.

## 10. Үүрэг × эрх
| Үйлдэл | super-admin | org-admin | HR (hr:read) | Нэгжийн удирдлага | Энгийн ажилтан |
|---|---|---|---|---|---|
| Модал харах + ack | тийм | тийм | тийм | тийм | тийм (тест өгөгчөөс бусад) |
| Vision засах | тийм | тийм (organizations:update) | үгүй | үгүй | үгүй |
| ХАБЭА засах (бүх нэгж) | тийм | тийм (`seed.ts:256`) | үгүй | үгүй | үгүй |
| ХАБЭА засах (өөрийн нэгж) | тийм | тийм | үгүй | `safety:manage:unit` бол | үгүй |
| Зураг upload | тийм | тийм | үгүй | **safety:manage:unit-д ҮГҮЙ** | үгүй |
| Тайлан (бүх org) | тийм | hr:read бол | тийм | үгүй | үгүй |
| Тайлан (нэгж) | — | — | — | briefing:report:unit / safety:manage + isManager | өөрийн мөр |
Ажилтан sidebar-ын "Танилцсан тайлан"-г `hr:read`/`safety:manage`/`briefing:report:unit`-тэй үед л харна (`sidebar.tsx:79`); бусад нь URL-ээр өөрийн мөрөө харж болно.

## 11. Хэрэглэгчийн урсгал
1. Ажилтан нэвтэрнэ → `(app)/layout` `getMyBriefing()` → `shouldShow` бол `DailyBriefingModal` нээгдэнэ.
2. "Танилцсан" → `acknowledgeBriefing` (tx: primary нэгж + одоогийн version-ууд → upsert ack) → модал хаагдана.
3. Админ `/safety-briefings` → нэгж сонгох → RichTextEditor → "Хадгалах" → `upsertSafetyBriefing` (Zod → эрх/scope → org шалгалт → sanitize → upsert version+1 → audit → revalidate). Дараагийн нэвтрэлтэд бүх ажилтанд дахин модал гарна (version өссөн).
4. Удирдлага `/briefings/report` → preset/огноо/нэгж → URL query → `getBriefingReport` → карт + chart + матриц.

## 12. Хуудаснууд
| Route | Зорилго | Орох зам |
|---|---|---|
| (модал, бүх хуудас) | Өдрийн танилцуулга | layout автоматаар |
| /safety-briefings | Нэгж бүрийн ХАБЭА засвар | Settings хуудас (`settings/page.tsx:42-47`, safety:manage[:unit]) |
| /briefings/report | Танилцсан тайлан | sidebar:79 |
| /vision | Vision засвар (энэ жагсаалтад хуудас нь байхгүй — action-аар л харсан) | Шалгах боломжгүй |

## 13. Бусад модультай хамаарал
- **Org/units/HR:** primary нэгж (`userOrgUnits`), `employeeProfiles.profileStatus`, `getUnitScopeIds`, `orgPeopleOrderBy`.
- **RichTextEditor / sanitize / privateStorage:** зураг upload ба HTML render (`RichTextContent`).
- **Layout:** quiz-taker/compliance gate-тэй зэрэгцэж гарна; **leave-guard** эрхийн жагсаалттай синк (`leave-guard.ts:9-20`).
- **Audit log, branding (модал толгой).**

## 14. Хэрэгжилтийн байдал
- Модал, ack, vision/ХАБЭА засвар, тайлан: **ажиллана**.
- **Дутуу:** шинэчлэлийн мэдэгдэл, нэгжийн удамшил, албан тушаалаар тусгайлсан заавар, "уншсан" мэдүүлгийн хүчинтэй хугацаа/PDF экспорт байхгүй. `getMyAckHistory` ашиглагддаггүй (орхигдсон).
- Тест байхгүй.

## 15. Анзаарсан асуудлууд
| # | Ач | Байршил | Тайлбар / давтах зам |
|---|---|---|---|
| 1 | Дунд | `daily-briefing.ts:600-612` | Историк өдрийн нэрлэсэн хуваарь нь **одоогийн** ажилтны тоо. Сая ажилд орсон/гарсан ажилтан өмнөх өдрүүдийн хувийг хэмжээгээр нь өөрчилнө. Мөн заавар/vision огт байхгүй (ack хийх шаардлагагүй) нэгжийн хүмүүс 0% болж тайланг гажуудуулна. |
| 2 | Дунд | `daily-briefing.ts:603-612`, `report/page.tsx:21-30` | Default муж = энэ сарын бүтэн хугацаа → ирээдүйн өдрүүд (0%) дундаж хувьд орно; бямба/ням/баяр ч тоологдоно → "Дундаж хувь" хэт доогуур. |
| 3 | Дунд | `daily-briefing.ts:520-536` vs `:556-567` | Нэгжийн dropdown-ын тоо (`COUNT DISTINCT` бүх `userOrgUnits`) ба тайлангийн хүн (зөвхөн primary нэгж) ялгаатай; unit шүүлт (`inArray([unitId])`) дэд нэгжийг оруулдаггүй (scope-ын шүүлтгүй үед ч). Давтах: эх нэгж сонгоход дэд нэгжийн хүн гарахгүй. |
| 4 | Дунд | `daily-briefing.ts:460-465` | `safety:manage` (org-level) эрхтэй боловч `hr:read`-гүй, `isManager` биш хэрэглэгч тайланд **хоосон** нэгжийн scope үзнэ; org-level эрх нь "бүх нэгж" гэж ойлгогдох ёстой (`:258,323`-д `safety:manage` бүх нэгж гэж үздэгтэй зөрнө). |
| 5 | Дунд | `report/page.tsx:42`, `daily-briefing.ts:438-445` | `getBriefingReport` нь буруу/90-аас урт огнооны үед `throw new Error` — `guard` зөвхөн FORBIDDEN-ыг барьдаг тул хэрэглэгч URL-д `startDate` засахад (эсвэл custom date picker-ээр 90+ хоног сонгоход) 500 алдааны хуудас. `2025-13-45` regex-ээр бүтэн давж `generateDates` хоосон болно. |
| 6 | Дунд (UTC+8) | `report/page.tsx:22-29`, `BriefingFilters.tsx:32-56`, `daily-briefing.ts:65-67` | "Өнөөдөр" гурван газар гурван өөр цагаар: сервер локал (`TZ=Asia/Ulaanbaatar` prod-д), хөтчийн локал (preset), `generateDates` UTC. Prod сервер зөв TZ-тэй ч dev/өөр орчин (TZ тохируулаагүй) болон хөтөч UTC+8-аас өөр бүстэй хэрэглэгч (мөн сарын 1-ний 00:00–08:00) үед `todayPct`, "Энэ сар" preset нэг өдрөөр зөрнө. Ack-ийн өдөр серверийн TZ-д хамаарах тул Docker-ээс гадуур ажиллуулбал 00:00–08:00-д өмнөх өдрөөр бичигдэнэ. |
| 7 | Дунд | `daily-briefing.ts:183-199` | Ack-д хадгалагдах version нь модал нээсэн үеийнх биш ack хийх мөчийнх. Админ засвар хийх зуур хэрэглэгч шинэ контентыг хараагүй атлаа "танилцсан" гэж тэмдэглэгдэнэ. `getMyBriefing`-ийн version-ыг клиентээс дамжуулж тулгах хэрэгтэй. |
| 8 | Дунд | `DailyBriefingModal.tsx:29-34` | `await acknowledgeBriefing()`-ийн үр дүнг шалгахгүйгээр `setOpen(false)` → бүртгэл амжилтгүй (AuthError/DB алдаа) байсан ч чимээгүй хаагдана, хэрэглэгч танилцсан гэж боддог, тайланд ✓ байхгүй. Мөн модал Esc/гадна дарж хаагдана (`:39`) — заавал танилцах (mandatory) биш, зөвхөн дараагийн ачаалалд дахин гарна. |
| 9 | Дунд | `sanitize.ts:35` | `ALLOWED_ATTR` дотор `class` байна → rich text-д `class="fixed inset-0 z-50 …"` (Tailwind) оруулж UI давхарлах/dark-pattern хийх боломжтой (зөвхөн засварын эрхтэй хэрэглэгч, гэхдээ unit manager-д ч нээлттэй). `class`-ийг whitelist-ээр хязгаарла эсвэл хасах. |
| 10 | Бага | `briefing-image-upload.ts:25` | MIME нь клиентийн `file.type` — magic-byte шалгалт байхгүй (Excel импортод байдаг). `catch {}` бүх алдааг нэг мессежээр нууна; хуучин/орхигдсон зураг цэвэрлэх, org quota байхгүй. |
| 11 | Бага | `briefing-image-upload.ts:16-20` | `safety:manage:unit`-тэй хэрэглэгч заавар засах боломжтой ч зураг upload хийх эрхгүй — RichTextEditor-ийн default upload тэдэнд "эрх байхгүй" алдаа. Мөн нэгж манагер өөр нэгжид `briefings/{orgId}` замд хуулна (нэгж scope-гүй). |
| 12 | Бага | `daily-briefing.ts:257-284` | `orgUnits.isActive` шалгахгүй (идэвхгүй нэгжид заавар үүснэ); ХАБЭА заавар хоосон сэргэхэд ч version өснө → хоосон агуулгатай шинэчлэлд ack шаардахгүй (зөв) боловч аудит "шинэчлэгдлээ" гэж гарна. Audit summary-д нэгжийн нэр байхгүй (зөвхөн metadata). |
| 13 | Бага | `daily-briefing.ts:86-91,157-162` | `isPrimary` олон байвал `limit(1)` эрэмбэгүй → тогтворгүй нэгж (ack-д зөрөөтэй `orgUnitId`). `briefing_acknowledgments.org_unit_id` нь тайланд ашиглагддаггүй. |
| 14 | Бага | `DailyRateChart.tsx:23-27,49-53,82-96` | Шууд бичигдсэн hex өнгө (`#22c55e`, `#f59e0b`, `#ef4444`, `#334155`, `#ffffff`, `#1e293b`…) + `resolvedTheme` JS-ээр dark ялгах — CLAUDE.md-ийн "token ашигла" дүрэм зөрчсөн (`--success/--warning` token байхгүй тул түр зуурын). |
| 15 | Бага | `BriefingSummaryCards.tsx:22-33`, `EmployeeMatrixTable.tsx:77-80` | Карт дахь 80/50 босго тайлбар text-д (`page.tsx:58`) давхар бичигдсэн (DRY); матрицын sticky нэр/нэгж баганын `bg-background` нь зөөлөн mix (`bg-muted/15`) мөртэй ялгагдахгүй; `✓` зөвхөн өнгө+тэмдэг, `aria-label` байхгүй (a11y). |
| 16 | Бага | `daily-briefing.ts:637-654` | `getMyAckHistory` ашиглагдаагүй (dead code). `acknowledgeBriefing` `revalidatePath`-гүй: layout-ийн `getMyBriefing` дахин ачаалагдах хүртэл `shouldShow` хуучин (router refresh хийвэл л шинэчлэгдэнэ). |
| 17 | Бага | `DailyBriefingModal.tsx:45` | `<img>` (next/image биш) + `orgLogoUrl`; alt орчуулга зөв, асуудал бага. `useState(data.shouldShow)` нь prop өөрчлөгдсөн үед шинэчлэгдэхгүй (layout-ийн soft refresh-д модал дахин нээгдэхгүй). |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/briefings/report/_components/BriefingFilters.tsx
- [x] src/app/(app)/(guarded)/briefings/report/_components/BriefingSummaryCards.tsx
- [x] src/app/(app)/(guarded)/briefings/report/_components/DailyRateChart.tsx
- [x] src/app/(app)/(guarded)/briefings/report/_components/EmployeeMatrixTable.tsx
- [x] src/app/(app)/(guarded)/briefings/report/loading.tsx
- [x] src/app/(app)/(guarded)/briefings/report/page.tsx
- [x] src/app/(app)/(guarded)/safety-briefings/_components/SafetyBriefingsClient.tsx
- [x] src/app/(app)/(guarded)/safety-briefings/page.tsx
- [x] src/components/shared/DailyBriefingModal.tsx
- [x] src/db/schema/briefings.ts
- [x] src/lib/validators/briefings.ts
- [x] src/server/actions/briefing-image-upload.ts
- [x] src/server/actions/daily-briefing.ts
