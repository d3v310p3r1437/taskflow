---
name: pattern-leftjoin-fanout
description: HR list/dashboard queries LEFT JOIN appointment-derived tables without aggregation — row fan-out risk when an employee has multiple isCurrent rows
metadata:
  type: project
---

`getEmployees` (src/server/actions/employees.ts) болон HR dashboard query-нүүд нэг ажилтны мөр дээр `employeeAppointments`-г `isCurrent=true` нөхцөлөөр LEFT JOIN хийдэг боловч aggregation/DISTINCT байхгүй.

**Why:** `employee_appointments`-д `isCurrent` дээр unique constraint БАЙХГҮЙ (src/db/schema/employee-employment.ts). Нэг ажилтан зэрэг олон идэвхтэй covering appointment-тэй байж болно (жишээ нь `havsran` + `tur_orlon` хоёулаа `isCurrent=true`, тус бүр өөр хүнийг орлоно). Тэр тохиолдолд covering LEFT JOIN ажилтны мөрийг дубликатлаж, жагсаалтад нэг хүн 2 удаа гарна. Subtype-аар хязгаарласан fallback primary JOIN (undsen/geree/turshilt) мөн адил онолын хувьд fan-out гаргаж болзошгүй.

**How to apply:** HR/appointment-тэй холбоотой list эсвэл COUNT query хянахдаа: (1) `isCurrent=true`-аар JOIN хийсэн appointment бүрт нэг ажилтан олон мөртэй байж болох эсэхийг бод; (2) гарц нь жагсаалт бол DISTINCT ON / aggregation, count бол `count(distinct ...)` хэрэгтэй эсэхийг шалга. dashboard query-нүүд аль хэдийн `count(distinct employeeId)` хэрэглэдэг (#5/#6/#21) — энэ нь зөв. Харин `getEmployees` covering JOIN дубликат хамгаалалтгүй. Холбоотой: [[convention-org-isolation-fk]].
