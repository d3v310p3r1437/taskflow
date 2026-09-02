---
name: convention-quiz-taker-gate
description: quiz:take role-marker perm + (guarded) layout redirect is UX-gate not authz; /my-profile sits OUTSIDE the gate
metadata:
  type: project
---

Тест-өгөгч (quiz:take) хандалтын хумилтын загвар (2026-08).

- `quiz:take` бол ROLE-MARKER эрх, authz эрх БИШ. quiz-take.ts server action-ууд `requireSession()` л шаарддаг (permission шаарддаггүй) — тиймээс энгийн ажилтан quiz:take-гүйгээр тест өгсөөр байна (регресс алга), quiz:take нь зөвхөн "quiz-taker-only" горимыг ТАНИХАД хэрэглэгддэг.
- `isQuizTakerOnly(perms)` = `!includes("*") && includes("quiz:take") && every === "quiz:take"`. getMyPermissions суурь эрх нэмдэггүй тул `["quiz:take"]` цэвэр гарна. super-admin → `["*"]` тул хэзээ ч энэ горимд орохгүй.

**Why:** Layout redirect бол UX polish; жинхэнэ хамгаалалт бол server action бүрийн requirePermission. quiz-taker бусад модулийн эрхгүй тул FORBIDDEN авна (defense-in-depth). x-pathname-г proxy.ts бүх (guarded) route-д тавьдаг тул fail-closed.

**How to apply:**
- Route хаалтын цөм зөвхөн `(guarded)/layout.tsx`-д. `src/app/(app)/my-profile` нь (guarded)-аас ГАДНА → gate хүрэхгүй, quiz-taker URL-ээр очиж чадна (өөрийн дата тул эрсдэл бага, гэхдээ "бүх route хаагдана" зорилготой зөрчилддөг). Шинэ дээд-түвшний (app) хуудас нэмбэл gate-аас гадуур гарахыг анхаар.
- API routes (/api/*), /uploads нь layout-ийг тойрдог — тэдгээр өөрсдийн permission шалгалтад тулгуурлана.
- Sidebar-д quizTakerMode-ийг complianceLocked-оос ӨМНӨ шалгах ёстой (хоёулаа /quiz заадаг тул зөрчилгүй).
- ⚠️ ДАВТАГДАХ ЦООРХОЙ: `isQuizTakerAllowedPath` бол path-prefix allowlist (`/quiz`, `/quiz/`, `/notifications`, `/my-profile`, `/forbidden`). /quiz самбар дээр ГАРЧ ИРДЭГ но /quiz/**-аас ГАДНА амьдардаг шинэ контент нэмэгдэх бүрд quiz-taker дуугүй /quiz руу буцаж, dead-end үүснэ. Анхны тохиолдол: Үе 3 crossword play (`/crossword/[id]/play`, `/crossword/attempts/[id]`) — MyQuizBoard-д "Үгийн сүлжээ" таб гарсан ч тоглож чадахгүй. Шинэ "Миний тест" таб хянах бүрд allowlist-ыг ЗААВАЛ шалга (нарийн pattern-аар нэм, `/crossword/` бүхэлд нь БИШ — /crossword/manage, /crossword/bank нээгдэх эрсдэлтэй).
  2 дахь тохиолдол (2026-09-02, Word Search Үе 3): `/wordsearch/[id]/play`, `/wordsearch/attempts/[id]`
  дахин мартагдсан. Энэ удаад зөвхөн dead-end БИШ — `startWordSearchAttempt` UNIQUE(puzzle_id,user_id)
  attempt-ыг redirect болохоос ӨМНӨ үүсгэчихдэг тул хэрэглэгчийн ганц оролдлого шатаж, "Үргэлжлүүлэх"
  ч мөн /quiz руу буцаад бүрмөсөн гацдаг. Тоглох/үр дүнгийн route нэмсэн PR бүрд энэ файлыг шалга.
- Seed 3 газар (seed.ts/backfill/default-roles): "Тест өгөгч" role, зөвхөн quiz:take, org-admin/super-admin-ийн key массивт quiz:take ОРУУЛАХГҮЙ. default-roles нь константыг [[convention-audit-log]]-тэй адил guard файлаас импортолдог; scripts хоёр string-ийг hardcode хийдэг (drift эрсдэл).
