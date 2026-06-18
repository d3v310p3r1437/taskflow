---
name: pattern-reaction-no-zod-enum
description: toggleReaction now has REACTION_TYPES.includes guard; but getReactionDetails JOIN lacks users.organizationId filter (cross-org name leak risk)
metadata:
  type: project
---

ШИНЭЧЛЭГДСЭН (2026-06-18 review): toggleReaction дотор line ~930 `if (!REACTION_TYPES.includes(reactionType)) return {ok:false}` runtime guard нэмэгдсэн — өмнөх "Zod/enum guard байхгүй" асуудал ЗАСАГДСАН. Тиймээс reaction insert талдаа enum guard одоо байгаа.

Үлдсэн/шинэ хэв маяг: announcement reaction action-уудын users JOIN дээр organizationId шүүлт алгасах нь давтагдаж байна. getReactionDetails (innerJoin users on reactionId) дээр `eq(users.organizationId, orgId)` байхгүй. Reaction мөр бүр тухайн announcement-ийнх (announcementId нь org-validated) тул practically cross-org мөр орж ирэхгүй (reaction зөвхөн audience member-ээс орно), гэхдээ defense-in-depth конвенцоор JOIN бүрт org шүүлт байх ёстой. resolveRecipientIds доторх recipientUsers select (line ~579) дээр ч org шүүлтгүй — ижил хэв маяг.

**Why:** Бусад action (markAnnouncementRead, getReactionSummary) announcement-ийг org-аар шүүж байж л reaction/read уншдаг. JOIN дээр давхар org шүүлт нь RLS дээрх app-layer defense-in-depth конвенц.

**How to apply:** Reaction/read detail action review хийхэд users JOIN бүрт `eq(users.organizationId, orgId)` эсвэл announcementReactions.announcementId-ийн org-validation байгаа эсэхийг шалга. Холбоотой: [[convention-org-isolation-fk]].
