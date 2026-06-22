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

**How to apply:** Leave action review хийхдээ "balance check атомик уу" гэдгийг зөвхөн нэг action дотор биш, бүх олгох замуудын (request/approve/grant) хооронд тоолох олонлог жигд эсэхийг шалга. Жинхэнэ concurrency-safe болгохын тулд employeeId+year дээр advisory lock эсвэл SELECT ... FOR UPDATE хэрэгтэй — одоо зөвхөн transaction isolation дээр найдаж байгаа нь READ COMMITTED дор overbook нээлттэй. Related: [[pattern-approve-no-recheck]].
