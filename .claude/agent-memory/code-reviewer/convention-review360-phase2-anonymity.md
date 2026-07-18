---
name: convention-review360-phase2-anonymity
description: 360 review Phase 2 take+report anonymity baseline — what is secure (do NOT re-flag) and the two open gaps
metadata:
  type: project
---

360° review Үе 2 (санал өгөх + anonymous тайлан): `review-take.ts`, `review-report.ts`, `review-cycles.ts` (closeReviewCycle нэмсэн).

**Secure baseline — DO NOT re-flag:**
- `getReviewResult` payload (`ReviewResultData`) нь reviewer_user_id, assignmentId ХЭЗЭЭ Ч буцаахгүй. asgnRows.id зөвхөн дотоод relByAssignment map-д.
- Босго: `isHidden = (peer|report) && subCount(rel) < minResponses`. self/manager нээлттэй (зориуд).
- Blind-spot `othersScores` НУУСАН бүлгийг пулаас ХАСНА (`peerHidden ? [] : peerScores`) + `textGateMet` (total non-self ≥ min) үед л → equation-аар hidden avg гаргах эрсдэлгүй. othersAvg зөвхөн visible бүлгүүдийн pooled = redundant, шинэ мэдээлэл алга.
- Текст пул: `else if (textGateMet)` — total non-self босго. self текст тусдаа (ownStrengths/ownImprovements).
- submitReview GATE: `loadAssignmentForReviewer` (reviewerUserId===session AND org), cycleStatus==="active" шаардана (draft/closed reject). Бүх activeId-д 1–5 шаардана, activeIds Set-ээр өөр-org competency хаяна. tx: delete+insert answers, onConflictDoUpdate comment, update status.
- Result auth (req 8): isSelfView OR review:manage OR "*"; бусад бол {ok:false}→notFound.
- Multi-tenant: query бүр organizationId session-ээс. closeReviewCycle active→closed org-filter.
- Recharts inline hex (GROUP_COLORS + gridColor) — hsl(var()) БИШ, зөв.

**Open gaps (flagged f3f98bf):**
- 🟡 `ReviewGroupScore.count` self-view payload-д per-group submitted count задалдаг (peer.count/report.count) — progress[] зориуд хоосон байтал. Client count-г РЕНДЭРЛЭХГҮЙ ч network payload-д байгаа. Fix: isSelfView үед count-г 0/omit. Дэлгэрэнгүй [[pattern-review360-count-leak-selfview]].
- 🔵 cycleSchema minResponses .min(1) — admin 1/2 тавибал ганц peer/report хариулт групп avg болж деанонимжина. Floor (≥2/3) эсвэл сануулга байхгүй.
