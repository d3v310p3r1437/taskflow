---
name: pattern-reaction-no-zod-enum
description: toggleReaction now has REACTION_TYPES.includes guard; but getReactionDetails JOIN lacks users.organizationId filter (cross-org name leak risk)
metadata:
  type: project
---

ШИНЭЧЛЭГДСЭН (2026-06-18 review): toggleReaction дотор line ~930 `if (!REACTION_TYPES.includes(reactionType)) return {ok:false}` runtime guard нэмэгдсэн — өмнөх "Zod/enum guard байхгүй" асуудал ЗАСАГДСАН. Тиймээс reaction insert талдаа enum guard одоо байгаа.

ШИНЭЧЛЭГДСЭН (2026-06-22 review): getReactionDetails-ийн users JOIN дээр одоо `eq(users.organizationId, orgId)` нэмэгдсэн (announcements.ts ~line 1077) — өмнөх gap ЗАСАГДСАН. Үлдсэн жижиг ижил хэв маяг: resolveRecipientIds доторх recipientUsers select (~line 579 `WHERE users.id = ANY(...)`) дээр org шүүлт алга — гэхдээ recipientIds нь org-scoped resolveRecipientIds-аас ирдэг тул practically аюулгүй.

**Why:** Бусад action (markAnnouncementRead, getReactionSummary) announcement-ийг org-аар шүүж байж л reaction/read уншдаг. JOIN дээр давхар org шүүлт нь RLS дээрх app-layer defense-in-depth конвенц.

**How to apply:** Reaction/read detail action review хийхэд users JOIN бүрт `eq(users.organizationId, orgId)` эсвэл announcementReactions.announcementId-ийн org-validation байгаа эсэхийг шалга. Холбоотой: [[convention-org-isolation-fk]].
