---
name: convention-foreign-citizen-nullable-register
description: Foreign-citizen employees/children have registerNo=null; birth_date/gender columns are the single source, never re-parsed from register on read
metadata:
  type: project
---

Гадаад иргэн дэмждэг болсон (employee_profiles + employee_children):
`is_foreign` (bool default false) + `foreign_document_number` (varchar 50).
Гадаад бол `users.register_no` / children.`registration_no` = null; төрсөн огноо/хүйсийг
гараар (заавал) оруулна. Монгол бол хуучин ёсоор register-ээс parse.

**Rule (single source):** `birth_date`/`gender` БАГАНА л эцсийн эх сурвалж. Уншихдаа
register-ээс дахин parse хийхгүй. Бичих 4 зам бүр дүрмийг сахина:
createEmployee/updateEmployee (employees.ts), upsertChild (employee-extra.ts),
approveChangeRequest case "children" (employee-change-requests.ts). Switch солиход
server талд `isForeign ? null : ...` гэж эсрэг талбарыг цэвэрлэдэг (authoritative).
Register давхардлыг зөвхөн `registerNo` утгатай (Монгол) үед шалгана.

**Why:** multi-tenant + tampering — client parsed preview-д найдахгүй, сервер эцэст нь
багана руу зөв утга бичнэ.

**How to apply:** Гадаад иргэн хамарсан шинэ бичих зам нэмэгдвэл дээрх switch-cleanup +
final-source хэвийг давт. НЭЭЛТТЭЙ ЗӨРҮҮ: тусдаа `/users` admin CRUD
(src/lib/validators/users.ts, src/server/actions/users.ts) register-ийг ХАТУУ шаарддаг
(`.min(1).regex`) хэвээр — HR-ээр үүсгэсэн гадаад ажилтныг тэндээс засах боломжгүй.
Холбоотой: [[convention-child-registerno-rederive]], [[pattern-missing-drizzle-migration]].
