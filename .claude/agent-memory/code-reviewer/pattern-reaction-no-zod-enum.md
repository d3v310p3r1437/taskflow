---
name: pattern-reaction-no-zod-enum
description: toggleReaction trusts reactionType param against TS type only; no runtime Zod/enum guard before DB insert
metadata:
  type: project
---

toggleReaction(announcementId, reactionType) баталгаажуулалтгүйгээр reactionType-ийг шууд announcementReactions.reactionType багана руу INSERT/UPDATE хийдэг. ReactionType нь зөвхөн TS compile-time type — server action нь client-аас дуудагдах тул дурын string орж ирж болно. varchar(20) тул бараг юу ч хадгалагдана. getReactionSummary унших талдаа REACTION_TYPES.includes()-ээр шүүдэг тул хог утга нуугдана (тоологдохгүй) — гэхдээ DB-д орох нь буруу.

**Why:** Бусад announcement action бүр Zod schema-аар parse хийдэг (announcementSchema гэх мэт). Reaction нь enum-based давтагдах хэв маяг — toggleReaction, мөн ирээдүйд reaction нэмэх бусад action-ууд z.enum(REACTION_TYPES) guard хэрэгтэй.

**How to apply:** toggleReaction дотор эхэнд `if (!REACTION_TYPES.includes(reactionType)) return { ok:false, ... }` эсвэл z.enum parse нэмэхийг шаард. Reaction төрөлтэй шинэ action review хийхэд адил шалга. Холбоотой: [[convention-org-isolation-fk]] — client-аас ирэх параметрийг хэзээ ч бүү итгэ.
