---
name: convention-leave-advisory-lock
description: annual-leave concurrency guard uses pg_advisory_xact_lock(hashtext(profileId)::bigint) at tx start to serialize a single employee's leave requests/grants — xact variant auto-releases on commit/rollback
metadata:
  type: project
---

annual-leave.ts concurrency-safety хэв маяг (засвар 2026-06-22, шинэчлэгдсэн):

`requestLeave` (~439), `grantLeaveDirectly` (~1041), БА `approveLeaveRequest` (~534) гурвуул tx эхэнд:
`await tx.execute(sql\`SELECT pg_advisory_xact_lock(hashtext(${employeeId})::bigint)\`)`
lock-ийн ДАРАА: status re-check (approve), balance тоолох + overlap шалгах + insert/update хийнэ.

**approveLeaveRequest онцлог:** entitlement тооцоо (empProfile fetch + calcServiceYears + calcLeaveEntitlement) одоо lock-ийн ДАРАА tx callback дотор бүрэн хийгддэг (мөр 548-568). `entitlement` нь tx callback дотор `let` зарлагдаж, balance check (мөр 570-588) локал утгыг ашиглана. tx нь `{ ok, error? }` буцааж `if (!txResult.ok) return txResult` (мөр 598)-ээр шалгагдана.

**Why:** Нэг ажилтны (profileId) зэрэгцээ хүсэлтийг serialize хийж overbook хаана. `_xact_` variant нь tx commit/rollback дээр АВТОМАТААР суллагддаг — гар аргаар unlock хийх шаардлагагүй (энгийн `pg_advisory_lock` бол session-д үлдэх тул эндээс зайлсхийсэн нь зөв).

**How to apply (review checklist):**
- Lock зөвхөн нэг profileId-д суудаг тул өөр өөр ажилтны tx-ууд бие биеэ блоклохгүй → deadlock эрсдэлгүй (нэг tx нэгээс олон advisory lock авдаггүй; lock дараалал гэж байхгүй).
- hashtext() нь int4 (~4.3 тэрбум утга) буцаана; ::bigint cast нь зүгээр (advisory lock bigint түлхүүр хүлээдэг). Collision боломжтой ч зөвхөн хоёр өөр profileId ижил hash авбал нэг нь нөгөөгөө түр хүлээнэ — буруу үр дүн гарахгүй, зөвхөн бага зэрэг serialize болно. ~200 хэрэглэгчид practically үл мэдэгдэх.
- request/approve/grant ГУРВУУЛ ижил lock domain (hashtext(employeeId)) дотор тул overbooking бүрэн хаагдсан.
- approveLeaveRequest дотор entitlement-ийг `db.select` (tx БИШ)-ээр уншдаг (мөр 548, calcServiceYears дотор бас). Read-only тооцоо тул READ COMMITTED дор сүүлийн commit утгыг авна — зөв ажиллана, харин tx snapshot-д ОРОХГҮЙ. Overbooking-ийн гол хамгаалалт нь `tx.select`-ээр хийгддэг balance check тул аюулгүй. Тууштай байдлын үүднээс tx.select болгож болно (заавал биш).
- Overlap query: `lte(startDate, candidateEnd) AND gte(endDate, candidateStart)` — стандарт interval-overlap, [start,end] хаалттай мужийг бүрэн барина. Зөвхөн approved+pending шалгана (cancelled/rejected зөв хасагдсан).
- `cancelLeaveByHr` advisory lock авдаггүй ч partial болон full UPDATE хоёулаа status-conditioned `.where(... eq/inArray(status, ...))` + `.returning()`-тэй болсон → compare-and-swap. Davhar cancel-д нэг UPDATE л amjilttai (`if (!updated)` partial→full уначихна; `if (!cancelled) return error`). Lock-гүйгээр зөв.

Related: [[pattern-leave-balance-not-atomic-vs-grant]], [[pattern-leave-no-overlap-guard]].
