# Модуль: dashboard (Хяналтын самбар)

## 1. Зорилго
Нэвтэрсэн хэрэглэгчийн байгууллагын ерөнхий дүр зургийг нэг хуудсанд харуулна: алсын хараа / эрхэм зорилгын hero хэсэг (байгаа үед), идэвхтэй ажилтан, нэгж, албан тушаалын тоо ба тэдгээрийн задаргаа. Зөвхөн унших хуудас — мутаци байхгүй. Өгөгдлийг server component дотроос шууд Drizzle-ээр уншдаг (server action/service давхаргагүй).

## 2. Үйлдлүүд
- `/dashboard` хуудсыг үзэх (зөвхөн унших). Өөр үйлдэл, товч, холбоос байхгүй.

## 3. Бизнесийн дүрмүүд
- Идэвхтэй ажилтны тоо = `users.organization_id = orgId AND users.is_active = true` — `dashboard/page.tsx:25`. Profile статус (`on_leave`, `terminated` г.м.) шүүгдэхгүй.
- Нэгжийн тоо = идэвхтэй `org_units` — `page.tsx:26`.
- Албан тушаалын тоо = байгууллагын бүх `positions` (идэвхтэй эсэх шүүлтгүй) — `page.tsx:27`.
- Нэгжийн задаргаа: `unit_types.name`-ээр group, `NULL` → "Тодорхойгүй" — `page.tsx:28-34, 79-80`. Эрэмбэ: `["Алба","Газар","Хэлтэс","Төв","Салбар"]` хатуу кодлосон нэрээр, бусад нь `localeCompare("mn")` — `page.tsx:78-88`.
- Албан тушаалын задаргаа: `positions.position_type`-ээр — `page.tsx:35-39, 95-97`.
- Ажилтныг албан тушаалын төрлөөр: `COALESCE(userOrgUnits(primary).position.position_type, current appointment.position.position_type)`; appointment нь `is_current = true` ба `appointment_subtype IS NULL OR IN ('undsen','geree','turshilt')` — `page.tsx:19-22, 40-59`. 0 тоотой мөрийг хасна — `page.tsx:101`.
- Төрлийн шошгыг `POSITION_TYPE_LABELS`-ээр орчуулж, `POS_TYPE_ORDER` (шошгоор) эрэмбэлнэ — `page.tsx:90-102`.
- Hero хэсэг зөвхөн `vision_content` эсвэл `mission_content` trim хийгээд хоосон биш үед — `page.tsx:105-107`. HTML-ийг `RichTextContent` (`sanitizeHtml`) дамжуулж рендерлэнэ — `page.tsx:162-179`.
- Лого байхгүй бол байгууллагын нэрийн эхний үсэг, нэр байхгүй бол "О" — `page.tsx:109, 131-141`.

## 4. Төлөвийн шилжилт
Байхгүй.

## 5. Файлууд
- **routes**: `src/app/(app)/(guarded)/dashboard/page.tsx`
- **components**: `dashboard/_components/MetricCard.tsx` (ашиглагддаг), `dashboard/_components/RecentActivity.tsx` (хаана ч import хийгдээгүй — dead code)
- Холбогдох гадаад файл: `src/components/shared/RichTextContent.tsx` (`sanitizeHtml`), `src/lib/rbac/index.ts` (`getSessionOrgId`), `src/components/layout/sidebar.tsx:68` (цэс), `src/db/schema/briefings.ts:7` (`orgVision`), `src/db/schema/employee-employment.ts` (`POSITION_TYPE_LABELS`).

## 6. Өгөгдлийн хүснэгтүүд (зөвхөн уншина)
| Хүснэгт | Ашиглах багана | organization_id |
|---|---|---|
| users | id, organization_id, is_active | тийм, шүүнэ |
| org_units | organization_id, is_active, unit_type_id | тийм, шүүнэ |
| unit_types | name | (join) |
| positions | organization_id, position_type | тийм, шүүнэ |
| user_org_units | user_id, is_primary, position_id | үгүй (users-ээр дамжина) |
| employee_profiles | user_id, id | join |
| employee_appointments | employee_id, is_current, appointment_subtype, position_id | join |
| organizations | name, logo_url, brand_color | id = orgId |
| org_vision | organization_id, vision_content, mission_content | тийм, шүүнэ |

## 7. Server action / API route
Байхгүй. `page.tsx:16` зөвхөн `getSessionOrgId()` (session шаарддаг) дуудаж, 8 query-г `Promise.all`-оор шууд ажиллуулна (`page.tsx:24-72`). `requirePermission` байхгүй — бүх нэвтэрсэн хэрэглэгч харна. Бүх query `orgId`-ээр шүүгдсэн.

## 8. Background / SSE / lazy check
Хуудсанд өөрт нь байхгүй. (`(app)/layout.tsx:55-62` дахь layout-ын lazy check-үүд бүх хуудсанд ажилладаг — энэ модулийнх биш.)

## 9. Мэдэгдэл
Байхгүй.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR | нэгжийн удирдлага | энгийн ажилтан | тест өгөгч |
|---|---|---|---|---|---|---|
| /dashboard үзэх | ✓ (өөрийн `users.organization_id`) | ✓ | ✓ | ✓ | ✓ | (guarded layout /quiz руу хумина — `project-quiz-take-gate`; энэ модульд шалгаагүй) |

Эрхийн key шаардахгүй; sidebar-д ч permission заагаагүй (`sidebar.tsx:68`).

## 11. Хэрэглэгчийн урсгал
1. Хэрэглэгч цэсний "Хяналтын самбар" (`sidebar.tsx:68`) дарна.
2. `(guarded)` layout session/compliance шалгана → `DashboardPage` `getSessionOrgId()`.
3. 8 query зэрэг → тоо/задаргаа тооцоолно → hero (байвал) + 3 `MetricCard` рендерлэнэ.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах үүрэг | Орох зам |
|---|---|---|---|---|---|
| `/dashboard` | Байгууллагын тойм | Алсын хараа/зорилго, лого, ажилтан/нэгж/албан тушаалын тоо + задаргаа | байхгүй | бүх нэвтэрсэн | Sidebar "Хяналтын самбар" |

## 13. Бусад модультай хамаарал
- Байгууллага/брэнд (`organizations`), алсын хараа (`org_vision` — briefing модуль), байгууллагын бүтэц (`org_units`, `unit_types`), албан тушаал (`positions`), HR (`employee_profiles`, `employee_appointments`). Тооцооллын логик нь `getEmployees()`-тэй ижил гэж тайлбарласан (`page.tsx:21`) — давхардсан логик.

## 14. Хэрэгжилтийн байдал
- Тойм самбар: **бүрэн** (зөвхөн бүтэц/HR тоо).
- CLAUDE.md-д дурдсан гүйцэтгэлийн удирдлагын (даалгавар, төлөвлөгөө, үнэлгээ) KPI самбарт **байхгүй**.
- `RecentActivity` компонент: **орхисон** (import хийгдээгүй; `ENTITY_LABELS` зөвхөн 4 entity).
- `MetricCard` `trend` prop: **ашиглагдаагүй** (`page.tsx:189-215`-д дамжуулдаггүй).
- Loading/error state (`loading.tsx`, `error.tsx`) — жагсаалтад байхгүй, **шалгах боломжгүй** (жагсаалтаас гадуур).

## 15. Анзаарсан асуудлууд
1. **Дунд** — `page.tsx:40-59`: `employeeAppointments`-ыг `is_current=true` нөхцөлөөр LEFT JOIN хийгээд `count()` хийдэг. Нэг ажилтанд олон current appointment (жишээ нь `undsen` + `geree`) байвал мөр үржиж, задаргааны нийлбэр "Идэвхтэй ажилтан"-аас их болно. Олон current appointment зөвшөөрөгдөх эсэхийг **шалгах боломжгүй** (schema-гийн unique-ийг шалгаагүй). Давтах: нэг ажилтанд 2 current appointment оруулж самбарыг харах.
2. **Бага** — `page.tsx:25, 58`: Идэвхтэй ажилтны тоо `employee_profiles.profile_status`-ыг тооцдоггүй (чөлөөтэй/ажлаас гарсан profile-тай ч `users.is_active=true` бол тоологдоно). Tasks модуль `activeProfileFilter` ашигладагтай зөрнө.
3. **Бага** — `page.tsx:27, 35-39`: Албан тушаалын тоо идэвхгүй/устгагдсан албан тушаалыг шүүдэггүй (`positions`-д `is_active` багана байгаа эсэхийг шалгаагүй).
4. **Бага** — `page.tsx:97, 102`: `POS_TYPE_ORDER.indexOf` -1 буцаавал (шошго жагсаалтад байхгүй) тэр мөр эхэнд эрэмбэлэгдэнэ. `page.tsx:78`: нэгжийн төрлийн эрэмбэ байгууллага бүрт өөр нэртэй байж болох `unit_types.name`-д хатуу кодлогдсон.
5. **Бага** — `MetricCard.tsx:40`: inline `style={{ boxShadow: "var(--shadow)" }}`; `RecentActivity.tsx:63` `bg-[var(--accent)]/70` arbitrary утга, `:65` inline style. Конвенц inline style/arbitrary утгаас зайлсхийхийг шаарддаг.
6. **Бага** — `MetricCard.tsx:25-32, 91-92`: өнгө Tailwind palette-аар (`dark:` хувилбартай) — зөвшөөрөгдсөн боловч token биш (`--success` г.м.).
7. **Бага** — `page.tsx:132`: `<img>` шууд (next/image биш), `logoUrl` гаднын URL байж болно.
8. **Бага** — `RecentActivity.tsx:22`: `toISOString().slice(0,10)` UTC огноо (UTC+8-д шөнө 00:00–08:00 хооронд өмнөх өдөр гарна); `format.ts`-ийн `formatDate` ашиглаагүй. Компонент ашиглагдаагүй тул практик нөлөөгүй.
9. **Бага** — `page.tsx:16-72`: Бизнес логик (тооцоолол) RSC дотор шууд DB query — "service layer/Server Action" зарчимтай зөрнө, `getEmployees()`-тэй логик давхардсан (`page.tsx:21` коммент).
10. **Бага** — `page.tsx:24-72`: Query-үүд try/catch-гүй; нэг query алдаа өгвөл бүх хуудас унана (error boundary байгаа эсэх шалгах боломжгүй).

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/dashboard/_components/MetricCard.tsx
- [x] src/app/(app)/(guarded)/dashboard/_components/RecentActivity.tsx
- [x] src/app/(app)/(guarded)/dashboard/page.tsx
