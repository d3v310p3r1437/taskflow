---
name: convention-org-isolation-fk
description: Client-supplied FK ids referencing core tables (coversUserId, etc.) must be re-validated against session org inside the action — recurring gap in HR module
metadata:
  type: feedback
---

Client-аас ирдэг FK id parameter (жишээ нь `employeeAppointments.coversUserId` → `employeeProfiles.id`) бүрийг server action дотор session orgId-аар дахин баталгаажуулах ёстой. Зөвхөн FK constraint + RLS-д найдаж болохгүй.

**Why:** TaskFlow multi-tenant. `coversUserId` зэрэг талбар нь зөвхөн `employeeProfiles.id`-г заадаг бөгөөд DB түвшинд org хязгаарлалтгүй. Энэ нь CLAUDE.md дахь "Never trust a client-supplied id, verify it belongs to session org" дүрмийн давтагдах зөрчил байсан.

**Status (2026-06-14):** `upsertAppointment` (src/server/actions/employee-employment.ts:351-357) одоо `coversUserId`-ийн org-ийг `resolveProfile` ашиглан шалгадаг болсон — энэ конкрет зөрчил ЗАСАГДСАН. Дүрэм өөрөө хүчинтэй хэвээр, шинэ FK parameter нэмэгдэх бүрт давтан шалга.

**How to apply:** HR/employment server action хянахдаа validate→authorize дарааллын authorize шатанд бүх nested/optional FK id (coversUserId, appointmentId reference, substitute id гэх мэт) тус бүрд org-ийн харьяаллыг шалгасан query байгаа эсэхийг шалга. getActiveSubstitutes маягийн coversUserId-аар шүүдэг query нь аль хэдийн org-scoped profileId хэрэглэж байвал зүгээр. Холбоотой: [[convention-task-enums]].
