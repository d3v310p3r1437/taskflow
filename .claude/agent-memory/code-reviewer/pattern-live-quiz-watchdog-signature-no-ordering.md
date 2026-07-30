---
name: pattern-live-quiz-watchdog-signature-no-ordering
description: LiveQuizClient watchdog re-sync compares state signature by EQUALITY not ordering → in-flight getLiveSessionState can apply a stale-older state, moving UI backward
metadata:
  type: project
---

`LiveQuizClient.tsx` (quiz live/Kahoot) has a 3s watchdog: every tick `getLiveSessionState(sessionId)` then `if (stateSignature(res.data) !== lastSigRef.current) applyServerState()`. Signature = `` `${status}:${currentQuestionIndex}` `` — monotonic forward sequence (`active:0` → `question_result:0` → `active:1` → … → `finished`).

**The gap:** the guard is EQUALITY-diff, not ordering. The async watchdog request is issued while `lastSig=X`; during its round-trip an SSE event advances the client to `Y` (newer). If the watchdog's DB snapshot was read before `Y` committed, it returns `X`; response lands after SSE `Y`. `X !== Y` → `applyServerState(X)` → UI moves BACKWARD (e.g. question_result:2 re-shown after already at active:3). Low-probability (snapshot must straddle the transition) but real under load / many participants.

Fix direction: compute a monotonic rank from (index, phase) — e.g. `index*2 + (status==="question_result"?1:0)`, finished=Infinity — and only apply when fetched rank > current rank (forward), never on mere inequality. Preserves recovery purpose (missed forward event) while blocking backward.

Secondary 🔵: watchdog re-sync into question_result sets `lastQuestion = lastQuestionRef.current`, which is stale if the client missed that question entirely (late join / reconnect) → QuestionResultView may map correctAnswerText to the wrong question's answers.

**Why:** the design comment correctly handles countdown flicker (same-signature = skip, so remainingMs local, no re-apply) but conflated "different signature" with "newer state". Equality-diff is order-blind.
**How to apply:** whenever a poll/watchdog reconciles against a push stream (SSE/WS), the reconcile guard must be a monotonic ordering (version / updatedAt / rank), not equality — else in-flight stale reads regress the UI. See sibling [[pattern-live-quiz-shared-helper-no-org-filter]] for this module's org-guard state.
