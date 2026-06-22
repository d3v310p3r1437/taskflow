---
name: convention-leave-advisory-lock
description: annual-leave concurrency guard uses pg_advisory_xact_lock(hashtext(profileId)::bigint) at tx start to serialize a single employee's leave requests/grants — xact variant auto-releases on commit/rollback
metadata:
  type: project
---

annual-leave.ts concurrency-safety хэв маяг (засвар 2026-06-22):

`requestLeave` (line ~439) ба `grantLeaveDirectly` (line ~1037) tx эхэнд:
`await tx.execute(sql\`SELECT pg_advisory_xact_lock(hashtext(${profile.id})::bigint)\`)`
дараа нь balance тоолох + overlap шалгах + insert хийнэ.

**Why:** Нэг ажилтны (profileId) зэрэгцээ хүсэлтийг serialize хийж overbook хаана. `_xact_` variant нь tx commit/rollback дээр АВТОМАТААР суллагддаг — гар аргаар unlock хийх шаардлагагүй (энгийн `pg_advisory_lock` бол session-д үлдэх тул эндээс зайлсхийсэн нь зөв).

**How to apply (review checklist):**
- Lock зөвхөн нэг profileId-д суудаг тул өөр өөр ажилтны tx-ууд бие биеэ блоклохгүй → deadlock эрсдэлгүй (нэг tx нэгээс олон advisory lock авдаггүй; lock дараалал гэж байхгүй).
- hashtext() нь int4 (~4.3 тэрбум утга) буцаана; ::bigint cast нь зүгээр (advisory lock bigint түлхүүр хүлээдэг). Collision боломжтой ч зөвхөн хоёр өөр profileId ижил hash авбал нэг нь нөгөөгөө түр хүлээнэ — буруу үр дүн гарахгүй, зөвхөн бага зэрэг serialize болно. ~200 хэрэглэгчид practically үл мэдэгдэх.
- ХАМРААГҮЙ: `approveLeaveRequest` advisory lock авдаггүй (зөвхөн status re-check + tx). Тиймээс grant↔approve хооронд нэг lock domain байхгүй. Бүрэн жигдрүүлэхийн тулд approve-д мөн ижил lock нэмэх хэрэгтэй.
- Overlap query: `lte(startDate, candidateEnd) AND gte(endDate, candidateStart)` — стандарт interval-overlap, [start,end] хаалттай мужийг бүрэн барина. Зөвхөн approved+pending шалгана (cancelled/rejected зөв хасагдсан).

Related: [[pattern-leave-balance-not-atomic-vs-grant]], [[pattern-leave-no-overlap-guard]].
