# MP-17 Албан томилолт — дизайн ба хэрэгжүүлэх төлөвлөгөө

**Зорилго:** ажилтан томилолтын хүсэлт гаргаж, удирдлага баталж, буцаж ирээд тайлагнана. Батлагдсан
томилолтын өдөр ирцэд «тасалсан» биш **«Томилолттой»** гарна.
**Дараалал:** MP-17 → [MP-18](MP18_POLICIES_PLAN.md) → [MP-19](MP19_PETITIONS_PLAN.md) → [MP-22](MP22_SAFETY_PLAN.md). Тус бүр өөрийн branch, PR, rollout-той.

## Хийхгүй
Томилолтын зардлын норм/тооцоо, санхүүгийн батлалт, тушаал хэвлэх (MP-03 хийхгүй шийдвэр), машин захиалга.

## Арга
- **Сонгосон:** тусдаа `business_trips` хүснэгт, ирцийн ачаалагч чөлөөтэй адил уншина.
- Татгалзсан: `employee_leaves`-д «томилолт» төрөл нэмэх — ажилтныг «чөлөөтэй» болгож, системийн хандалт хаах (leave-guard), даалгавар өгөхийг хориглох дүрэмд орно. Томилолттой хүн ажиллаж байгаа.

## Дүрэм
1. Төлөв: `pending → approved | rejected`; `pending|approved → cancelled`; `approved → reported` (тайлан илгээсэн).
2. Нэг хүсэлтэд хүсэлт гаргагч + хамт явах хүмүүс (`business_trip_members`). Хүсэлт гаргагч өөрөө явахгүй байж болно (удирдлага бусдыг томилох); дор хаяж 1 гишүүн.
3. Батлах: `trip:manage` (бүх байгууллага) эсвэл `trip:manage:unit` (**бүх** гишүүн хүрээнд нь багтсан үед). Батлах эрхтэй хүн өөрийн томилолтоо ч батална (хэрэглэгчийн шийдвэр 2026-12-24, аудит лог-д `ownTrip` тэмдэгтэй); эрхгүй ажилтан батлахгүй.
4. Нэг хүний давхцсан `pending|approved|reported` томилолт хориотой (advisory lock, гишүүн бүрээр эрэмбэлж). Батлагдсан чөлөөтэй давхцвал анхааруулна, хориглохгүй.
5. Огноо UB; дээд тал нь 90 хоног; өнгөрсөн өдөрт 30 хоног хүртэл нөхөж гаргаж болно.
6. Ирц: дараалал баяр → чөлөө → **томилолт** → хуваарь → үндсэн цаг. Зөвхөн ажиллах ёстой өдөр `trip` болно; амралтын өдөр `day_off` хэвээр. Бүртгэл хийсэн бол цаг нь харагдана, хоцролт тооцохгүй.
7. Табель: код **«ТО»**, нийт дүнд «Томилолт» багана. KPI ирц: томилолтын өдөр **ирсэнд тооцогдоно**.
8. Модуль `trips` унтарсан ч батлагдсан томилолт ирцэд хэвээр тооцогдоно (өгөгдөл буруу «тасалсан» болохгүй).
9. Цуцлах: `pending`-ийг хүсэлт гаргагч, `approved`-ийг эхлэхээс өмнө хүсэлт гаргагч эсвэл хэдийд ч удирдлага (шалтгаантай).
10. Тайлан: дууссаны дараа гишүүн/хүсэлт гаргагч бичнэ, хавсралт 5 хүртэл. Дууссанаас 3 хоногийн дараа тайлангүй бол жагсаалтад «Тайлан дутуу» тэмдэг (сануулгын timer байхгүй).
11. Зардал: чөлөөт дүн (₮) + тайлбар, зөвхөн бүртгэл.

## Өгөгдөл
- `business_trips(id, organization_id, requested_by, destination varchar(300), purpose text, start_date, end_date, transport varchar(20) [car|bus|train|plane|other], cost_amount numeric(14,2)?, cost_note?, status, reviewed_by?, reviewed_at?, review_note?, cancelled_by?, cancelled_at?, cancel_reason?, report_text?, reported_by?, reported_at?, created_at, updated_at)`; CHECK `end_date >= start_date`, статус, тээвэр; index (org, status, start_date).
- `business_trip_members(id, organization_id, trip_id CASCADE, user_id RESTRICT, created_at)` UNIQUE(trip_id, user_id); index (user_id).
- `business_trip_attachments(id, organization_id, trip_id CASCADE, file_name, file_url, file_size, mime_type, uploaded_by, created_at)`.
- Гурвуулаа `orgIsolation()` + FORCE RLS; `organization_modules` CHECK-д `trips`.

## Нийтлэг шаардлага (4 модульд ижил)
- Шинэ dependency байхгүй. Action: `requireModule` → Zod → эрх → `db.transaction` → `writeAuditLog` → `void notify` → `revalidatePath`. Логик `src/lib/<модуль>/`-д, action нимгэн.
- RLS: schema + `docs/improvement/migrations/<mp>.sql` + `src/db/rls-tables.ts` + `scripts/rls-setup.ts` + DB тест. Хоёр дахь `db:push` = "No changes".
- Модуль: `registry.ts`, `nav-config.ts`, `catalog.ts` (org-admin анхдагч), `presets.ts`, `open-items.ts`, e2e `access-baseline.json`. «Бүрэн» багц автоматаар, «Төрийн байгууллага» багцад нэмнэ.
- Хавсралт `/api/uploads` + эрх шалгасан татах route. UI: theme token, утасны карт, хоосон/ачаалж буй төлөв.
- Rollout: backup → SQL → image → `backfill-permissions` → smoke. Командыг хэрэглэгч ажиллуулна.

## Алхмууд
- [x] **1. Ирцийн цөм.** `ExpectedDay.kind` ба `DayStatus`-д `"trip"`; `buildExpectedDay` input-д `onTrip`; `labels`, `timesheet` (`DAY_CODES.trip="ТО"`, `totals.trip`), `kpi`, Excel. Тест: `trip on a work day without punches is trip not absent`; `trip on weekend stays day_off`; `leave wins over trip`; `holiday wins over trip`; `trip with late punch has no lateness`; `trip day counts as attended for KPI`.
- [x] **2. Хүснэгт, RLS, модуль, эрх.** Дээрх 3 хүснэгт; `trip:manage`, `trip:manage:unit`. Тест: RLS идэвхтэй, өөр байгууллагын томилолт харагдахгүй; модулийн тоо 24.
- [x] **3. Логик.** `src/lib/trips/{rules,scope,core}.ts`: `createTripCore`, `reviewTripCore`, `cancelTripCore`, `reportTripCore`, `listTripsCore`; `load.ts` батлагдсан/тайлагнасан томилолтыг уншина. DB тест: давхцал, зэрэг хоёр хүсэлтээс нэг нь л орно, өөрийгөө батлахгүй, нэгжийн хүрээнээс гадуур гишүүнтэйг батлахгүй, батлагдмагц ирц `trip`, цуцалмагц буцна.
- [x] **4. Action + UI.** `src/server/actions/trips.ts`; `/trips` (Миний / Батлах / Бүгд таб), `/trips/new`, `/trips/[id]` (шийдвэр, цуцлах, тайлан, хавсралт); хавсралтын татах route.
- [x] **5. Шалгалт, баримт.** E2E: хүсэлт → батлах → ажилтны «Ирц»-д «Томилолттой» → тайлан; эрхгүй хэрэглэгч бусдын томилолт нээхгүй; 375 px. `verify --e2e`, review, CLAUDE.md, rollout баримт, PR.

## Миний шийдвэр (буруу бол засна)
Томилолт KPI-д ирсэнд тооцогдоно · чөлөөтэй давхцал зөвхөн анхааруулга · зардал зөвхөн бүртгэл · батлах эрх эхэндээ org-admin-д, бусад дүрд админ олгоно.
