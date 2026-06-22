---
name: pattern-leave-balance-not-atomic-vs-grant
description: annual-leave balance re-check is per-action atomic but cross-action (requestLeave pending vs grantLeaveDirectly approved) can still overbook because grant counts approved+pending while approve counts approved-only
metadata:
  type: project
---

annual-leave.ts amralt-ийн эрхийн хязгаар (entitlement) шалгалтын зөрүү:

- `requestLeave` (line ~437) transaction дотор approved+pending нийлбэрийг шалгана — зөв.
- `approveLeaveRequest` (line ~535) transaction дотор зөвхөн **approved**-ийг тооцоолно (pending хасагдсан), тус хүсэлтийн workDays нэмж шалгана. Энэ нь approve дээр давхар-баталгаажуулалт хийдэг — сайн.
- `grantLeaveDirectly` (line ~1017) transaction дотор approved+pending-г тооцоолно.

**Why:** Гурван action өөр өөр олонлогоор тоолдог тул хязгаарын утга жигд биш. approve үед pending бусад хүсэлтийг хасдаг (зориуд — pending overlap-ийг тооцохгүй), харин grant pending-ийг тооцдог. Concurrency хийгээд эдгээр зөрүү overbook үүсгэж болзошгүй ч row-lock (SELECT FOR UPDATE) байхгүй тул зэрэгцээ tx-ууд хоорондоо харагдахгүй.

**How to apply:** Leave action review хийхдээ "balance check атомик уу" гэдгийг зөвхөн нэг action дотор биш, бүх олгох замуудын (request/approve/grant) хооронд тоолох олонлог жигд эсэхийг шалга. Related: [[pattern-approve-no-recheck]], [[convention-leave-advisory-lock]].

**UPDATE 2026-06-22:** requestLeave + grantLeaveDirectly одоо tx эхэнд `pg_advisory_xact_lock(hashtext(profileId)::bigint)` авдаг болсон — нэг ажилтны concurrent request/grant serialize болж overbook хаагдсан. ГЭХДЭЭ `approveLeaveRequest` (line ~554) advisory lock АВДАГГҮЙ, зөвхөн status re-check + tx-д approved-only тоолно. Тиймээс grant↔approve, эсвэл хоёр зэрэг approve хооронд нэг lock domain дээр байхгүй: lock зөвхөн request+grant хооронд хүчинтэй. approve-д мөн адил advisory lock нэмбэл бүрэн жигдэрнэ. Тоолох олонлогийн зөрүү (approve approved-only, request/grant approved+pending) хэвээр.
