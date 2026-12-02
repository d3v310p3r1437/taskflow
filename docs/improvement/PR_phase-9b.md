# Сайжруулалтын 9b үе шат — modal, хуудасны төлөв, form, responsive, хэрэглэгчийн санал

Branch `improve/phase-9b-ux` → `master`. Төлөвлөгөө `PHASE9_PLAN.md` §3 (9.3–9.7, 9.9); шийдвэр D-48 (а), D-49 (б), D-50 (а) (2026-11-27), 9.5-ын хөнгөн загвар (2026-12-02), шинэ асуулт D-51. **Schema / SQL / env өөрчлөлтгүй.**

## Юу өөрчлөгдсөн
**9.3 — modal → Radix Dialog (D-48)**
- Шинэ shared `ModalFrame`: Escape, focus trap, focus буцах, хүртээмжтэй нэр, `busy` үед хаагдахгүй, нээгдэхэд биеийн эхний control-д focus.
- Гараар хийсэн 17 modal → `ModalFrame`: хурал 9, хүсэлт 3, чат 3, аудитын дэлгэрэнгүй, захидлын хүлээн авагчид; зарлал устгах → `ConfirmDialog`. Modal биш (live quiz тайз, медиа viewer, зургийн lightbox, чатын самбар) зориуд үлдсэн; тестийн «Хугацаа дууслаа» → `role="alertdialog"`.
- `ui/dialog` хаах товч «Close» → «Цонхыг хаах».

**9.4 — хуудасны төлөв**
- Монгол error boundary 4 түвшинд (`ErrorScreen`: «Дахин оролдох», «Нүүр хуудас», зөвхөн digest — `error.message` хэзээ ч үгүй); not-found: «Хуудас олдсонгүй» (Next-ийн англи 404-ийн оронд), аппын дотор «Бичлэг олдсонгүй».
- `PageSkeleton`; `dashboard/loading.tsx`. **Олдвор (D-51):** `loading.tsx` хуудсыг Suspense-д ороодог тул хуудас доторх `/forbidden` redirect stream дундуур (QUIZ-010) ба `notFound()` → HTTP 200 болно — модулийн loading хойшилсон.

**9.5 — form (хөнгөн загвар)**
- `FieldShell` — `FormField`-ийн RHF-гүй хувилбар (label↔id, `aria-invalid`, `aria-describedby`, `role="alert"`); `FormField` түүн дээр суурилна. RHF-гүй 22 формын 40 талбар + үлдсэн control-уудад шошго.
- Судалгааны форм серверийн `fieldErrors`-ийг асуулт/сонголтын доор харуулна; «бүгдийг уншсан», хүсэлтийн тайлан, feed «цааш үзэх» алдаанд toast.

**9.6 — responsive (D-49 (б))**
- Өдөр тутмын хуудсууд аль хэдийн mobile карттай байсан (9.0-ийн скан хуучирсан). Шинэ guard 390px-д 4 хуудсын хэвтээ гүйлгэлтийг барьсан → засагдсан: `PageHeader` товч мөр шилжинэ, даалгавар/хүсэлтийн tab, нэгжийн мод (утсан дээр үйлдэл харагдана — өмнө нь hover-оор л).

**9.7 — хэрэглэгчийн санал (D-50 (а))**
- U-12 уншаагүй цэг: хулгана 600 мс / дарах → нээхгүйгээр уншсан. U-06 томилгооны 2 dialog-д нэгж + албан тушаал хайлттай. U-03 хүүхдийн овог өмнөх хүүхдийнхээр. U-09 албан тушаалын төрөл + идэвхтэй хүний тоо. U-15 давхацсан үсэгт өмнөх үгийн өнгө ring-ээр.
- Шинэ санал U-18/U-19 (сарын хуваарь) бүртгэж шийдвэрлэсэн — дараагийн тусдаа ажил.

## Хэмжилт
| | 9a-ийн дараа | 9b-ийн дараа |
|---|---|---|
| axe color-contrast зангилаа (light / dark) | 86 / 41 | 70 / 36 |
| axe бусад дүрэм | 0 | 0 |
| 390px хэвтээ гүйлгэлттэй хуудас | 4 | 0 |

## Давхар шалгалт (code-reviewer, бие даасан)
Ноцтой 0 · Дунд 5 · Бага 10. Засагдсан: Escape нь combobox-ийн оронд бүх dialog-ийг хааж өгөгдөл устгадаг (Radix capture listener); «бүгдийг уншсан»-ы дараа мөр уншаагүй хэвээр (optimistic state); wordsearch updater доторх setter (StrictMode-д ring алга); guard тестүүд хоосон тэнцэх боломж (redirect-ийг хэмжсэн гэж тоолох, файл түвшний чөлөөлөлт, `_components` дахь `notFound()`); хүсэлт шилжүүлэх dialog-ийн dropdown хумигдах; хонхны тоолуур давхар буурах / сүлжээний алдаа; хүний тооны subquery-д `organization_id`; судалгааны сонголтын алдааны түлхүүр; `(app)/error` давхар scroll; групп үүсгэх үед хаагдах; таблетад нэгжийн үйлдэл; ижил өнгөтэй ring.
Үлдсэн (Бага, дараагийн ажил): `UnitCombobox`-д сумаар шилжих/typeahead байхгүй; `user_org_units.position_id` индекс (schema — зөвшөөрөл шаардана); FieldShell-ийн ерөнхий id (`title`, `note`) — нэг хуудсанд 2 форм зэрэг гарвал; ХН томилгооны dialog-д нэгжийн жагсаалт dialog дотор гүйлгэнэ; утсан дээр нэгжийн дээш/доош зөөх нуугдсан (зориуд).

## Шалгалт
- Шинэ: static guard (гар overlay мөрийн түвшинд, loading-ийн доорх `notFound()`, эцэг сегментийн loading × эрхийн redirect, error.tsx бүр `ErrorScreen`), unit `wordsearch-colors`, e2e `page-states.spec.ts`, `mobile-overflow.spec.ts` (77 хуудас × 390px).
- `verify --e2e` 80/80; 390px visual snapshot 12 зориуд шинэчлэгдсэн (desktop өөрчлөгдөөгүй).

## Production (DEPLOYMENT.md «9b»)
Зөвхөн код → build + up; буцаах image `pre-phase9b`. 9a-ийн A2 (`CSP_MODE=enforce`, 2026-12-08) үүнээс хамааралгүй.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
