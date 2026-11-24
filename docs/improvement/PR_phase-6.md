# Сайжруулалтын 6-р үе шат — Хуудас нэгтгэх ба навигаци

Branch `improve/phase-6-navigation` → `master`. Төлөвлөгөө `PHASE6_PLAN.md` (хэрэглэгч баталсан 2026-11-19; D-09, D-10 = A).

## Юу өөрчлөгдсөн
**Дэд бүтэц (6.0)**
- `src/lib/navigation/`: sidebar-ын нэг эх сурвалж (`nav-config.ts`), идэвхтэй цэс = хамгийн нарийн таарсан зам (`active.ts` — урт үл хамаарах жагсаалтыг сольсон), URL-аас автомат breadcrumb (`breadcrumbs.ts` + `AutoBreadcrumbs`), `?tab=` (`TabNav` — сервер холбоос, зөвхөн идэвхтэй tab-ын өгөгдлийг татна; `useUrlTab` — client), байнгийн redirect бүртгэл (`redirects.ts` → `next.config.ts`).
- Тест: `tests/unit/navigation.test.ts` (sidebar холбоос бүр хуудастай, redirect зорилт бүр хуудастай, эх нь хуудасгүй), `tests/e2e/guard/redirects.spec.ts` (хуучин URL бүр шинэ газраа очно).

**Нэгтгэл (6.1–6.3)** — хуучин URL бүр redirect (мэдэгдлийн DB link-үүд ажилласаар):
| Санал | Шинэ байршил |
|---|---|
| PC-01/04 | `/quiz/report?tab=crossword|wordsearch`; тест, үгийн сүлжээ, үг олдог — нэг «ТЕСТ, ТОГЛООМ» бүлэг |
| PC-08 | `/kpi?tab=my|report|manage` |
| PC-13/14 | `/meetings?tab=report`; «Шинэ хурал» dialog (`?new=1`) |
| PC-23/24/26 | `/announcements?tab=manage`, `/surveys?tab=manage`, `/requests?tab=report` |
| PC-11 | `/tasks?tab=my|assigned|unit` |
| PC-15/16 | `/leave?tab=my|requests|calendar|balances|settings` (HR-д «Хүсэлтүүд» анхдагч) |
| PC-17 | `/work-schedule?tab=monthly|report|types|positions` («ХҮНИЙ НӨӨЦ» бүлэгт) |
| PC-18 | `/hr?tab=employees|dashboard|children|requests` |
| PC-22 | `/units?tab=units|types|positions` («Байгууллагын бүтэц») |
| PC-05 | `/settings` дэд цэс; `/settings/vision`, `/settings/safety` |
| PC-20 (A) | `/users` = нэвтрэх эрх (үйлчилгээний данс); ажилтны томилгоо `/hr/[id]`-д; `/hr`-д «Профайлгүй / Нэгж сонгоогүй» |

**`/roles` (6.4, RBAC Г)**: модулиар бүлэглэсэн Монгол шошго, «Бүх байгууллага / Өөрийн нэгж» нэг сонголт, «засах ⇒ харах» автомат (түгжээтэй), Эмзэг/Платформ тэмдэг, өөрт байхгүй эрхийг сануулах (сервер AUTH-004 хэвээр), «Энэ эрх хэнд байгаа вэ», дүр хуулах, хэрэглэгчийн «Нийт эрх».

## Эрх
- Tab бүр өмнөх хуудсынхаа эрхтэй; сервер шалгалт (`guard`/`requirePermission`) хэвээр. `access-baseline.json`: хасагдсан route-ууд л гарсан, шинэ `/tasks`, шилжсэн `/settings/vision|safety` хуучин ангиллаараа нэмэгдсэн.
- Санаатай засвар: нэгжийн төрлийн жагсаалт `unit-types:list` шаардана (өмнө нь session л, SEC-003).
- Хуучин `/crossword/report`-д forbidden байсан хэрэглэгч одоо `/quiz/report` (өөрийн статистик) руу очно — тоглоомын өгөгдөл `crossword:manage`-гүйд харагдахгүй хэвээр.

## Засагдсан алдаа (замдаа)
- Цагийн хуваарийн мэдэгдэл ажилтанд эрхгүй `/work-schedule` руу заадаг байсан → `/my-schedule`.
- Амралтын мэдэгдлийн холбоос тодорхой tab руу (`?tab=my|requests`).

## Шалгалт
- `npm run verify -- --e2e` ногоон: tsc, lint, vitest, build, e2e 71/71 (шинэ: redirect бүрийн e2e, `/roles` засварлагчийн урсгал).
- Бие даасан давхар шалгалт (opus): эрх, redirect, dynamic route мөргөлдөөн, nav дэд бүтэц, шинэ action-уудын байгууллагын тусгаарлалт — бүгд баталгаажсан, Ноцтой 0; Дунд 2 (дүр хуулах нэрийн урт, uuid шалгалт) засагдсан.
- Туршилтын орчин: seed-ийн нэг даалгаврын хугацаа хуучирч хугацаа хэтэрсэн modal ажилтны урсгалуудыг хааж байсныг зассан.

## Шийдвэр шаардсан
- **D-34:** эрх олгох тааз `hr:read` эзэмшигчид илүү нарийн `hr:read:unit`-ийг олгохыг зөвшөөрөх үү? Одоо org-admin нэгжийн хүрээтэй дүр үүсгэж чадахгүй (зөвхөн super-admin). Санал: (а) зөвшөөрөх.

## Тоо
Хуудас 125 → 101, sidebar ≈59 → 39 цэг, бүлэг 14 → 11, redirect 28.

## Хойшилсон
PC-02/07/09/10/12/21/25/27 (дунд/бага ашиг), PC-29 + SP-01…06 → 8-р үе шат, NV-12 header хайлт → ROADMAP; PC-03/06/19/28 татгалзсан. Ажиглалт: зарлалын картад `<p>` HTML шошго текстээр харагдана (6-аас өмнөх, шалгах).

## Production
Schema, өгөгдлийн өөрчлөлт **байхгүй** — зөвхөн код (DEPLOYMENT.md «5-р үе шат»-ын алхмууд). Deploy-ийн дараа: хуучин холбоос (жишээ `/leave/requests`, `/hr/change-requests`) шинэ tab руу очиж байгааг, sidebar-ын «Хүний нөөц» дээрх хүсэлтийн тоог шалгах.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
