---
name: pattern-leave-no-overlap-guard
description: requestLeave/grantLeaveDirectly never reject self-overlapping annual leave date ranges; only yearly entitlement total is enforced, so a user can hold two overlapping pending/approved leaves
metadata:
  type: project
---

annual-leave.ts: requestLeave болон grantLeaveDirectly нь нэг ажилтны хүсэлтүүдийн **огнооны давхцлыг** шалгадаггүй. Зөвхөн жилийн нийт workDays нь entitlement-ээс хэтрэхгүй эсэхийг шалгана.

**Why:** Хоёр өөр огноотой хүсэлт нийт хоног нь эрхэд багтаж байвал хоёулаа зөвшөөрөгдөж болно — гэхдээ давхцсан огноотой (жишээ нь 1-р сарын 5-10 ба 1-р сарын 8-15) хоёр хүсэлт нэгэн зэрэг pending/approved байж болно. leave-rules.ts-ийн checkConflictsCore нь зөвхөн **нэгжийн дотор хэдэн хүн зэрэг амарч байгааг** (max-concurrent) шалгадаг бөгөөд ийм-ажилтан-өөртэйгөө давхцах эсэхийг хаахгүй. Түүнчлэн checkConflicts нь зөвхөн client-ийн UI анхааруулга — server insert-ийн өмнө дуудагддаггүй (зөвлөмжийн шинжтэй).

**How to apply:** Leave-request урсгал шалгахдаа "нэг ажилтан огноо давхцсан 2 хүсэлт үүсгэж чадах уу" гэдгийг тусад нь шалга. Одоогийн байдлаар чадна — overlap guard байхгүй. UNIQUE constraint мөн байхгүй.
