---
name: pattern-leave-recalc-unbounded
description: public-holidays.ts recalcLeaveEndDate fires Promise.all of one UPDATE per active+pending leave request on every holiday add/delete, with no batching/limit — unbounded write fan-out
metadata:
  type: project
---

public-holidays.ts `recalcLeaveEndDate(orgId)` нь баяр нэмэх/устгах/солих бүрд дуудагдаж, тухайн org-ийн БҮХ approved+pending амралтыг татаад тус бүрт нэг UPDATE-ийг `Promise.all`-аар зэрэг явуулна.

**Why:** Хязгаар/batch байхгүй. ~200 хэрэглэгчтэй org-д олон амралт байвал нэг баяр устгахад хэдэн арван-зуун UPDATE зэрэг хальж, холболтын pool шавхагдаж болно. Мөн бүх UPDATE нэг transaction-д биш тул хагас явж тасарвал зөрүүтэй state үлдэнэ. addPublicHoliday дотор insert tx-д ороогүй (recalc tx-аас гадуур).

**How to apply:** Holiday CRUD action review хийхдээ recalc fan-out-ийг анхаар. deletePublicHolidays нь олон org даяар Promise.all(recalc) хийдэг тул super-admin-ийн нэг үйлдэл бүх org-ийн амралтыг дахин тооцоолох N×M өргөтгөл үүснэ.

**UPDATE 2026-06-22:** recalc одоо `recalcLeaveEndDate(orgId, client=db)` болж tx object хүлээн авдаг; бүх 4 mutation (add/delete/deletePublicHolidays/replace) recalc-ийг ӨӨРИЙН insert/delete-тэй НЭГ tx дотор дууддаг болсон — хагас явж тасрах атомик асуудал шийдэгдсэн. Fan-out (org-ийн БҮХ амралт × UPDATE, batching/limit-гүй) ХЭВЭЭР; deletePublicHolidays олон org даяар Promise.all(recalc) хийсээр. БОЛГООМЖ: recalc доторх `newEnd.toISOString().slice(0,10)` нь UTC slice — UTC+8 дээр local midnight → өмнөх өдөр болж endDate 1 хоног урагшилж болзошгүй. requestLeave/grant нь `toLocalDateStr` ашигладаг тул recalc-тай зөрчилдөнө. Засвар: recalc-д бас toLocalDateStr хэрэглэ.
