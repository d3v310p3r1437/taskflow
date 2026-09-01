---
name: pattern-success-only-timestamp-kills-throttle
description: Autosave/poll "last success" timestamp updated only on ok — combined with a maxWait==0 fast path it turns sustained failures into a request-per-keystroke storm (no backoff)
metadata:
  type: feedback
---

When a debounced client loop uses `lastSuccessRef` to compute `delay = elapsed >= MAX_WAIT ? 0 : DEBOUNCE`,
moving the ref update into the success branch only (correct for freshness) removes the failure throttle:
after one failure the elapsed time never resets, so every state change fires an immediate request.

**Why:** the ref then serves two jobs — "how stale is the saved snapshot" (must be success-only) and
"how recently did we hit the server" (must be attempt-based). Sustained server/DB failure makes the
client hammer one action per keystroke with no backoff.

**How to apply:** when reviewing an autosave/poll with a maxWait fast path, check for a SECOND ref
(`lastAttemptAt`) or a minimum floor on `delay`. First seen in
`src/app/(app)/(guarded)/crossword/[id]/play/_components/CrosswordPlayGrid.tsx` (fireAutosave,
AUTOSAVE_DEBOUNCE_MS 7s / AUTOSAVE_MAX_WAIT_MS 15s) — low severity there because the only permanent
failure mode (Zod >500 answers) is unreachable at max grid 30×30.
Related: [[pattern-debounce-autosave-no-maxwait]], [[convention-crossword-close-expiry]].
