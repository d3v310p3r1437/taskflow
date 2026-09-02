---
name: pattern-copied-gate-misses-local-extra
description: When a cross-cutting gate (audience/targeting) is ported from a sibling module, the destination's own extra write path (e.g. wordsearch joinAsParticipant) is left ungated
metadata:
  type: project
---

Porting a gate module-to-module (quiz → crossword → wordsearch audience/targeting) covers
only the code paths that exist in the SOURCE module. Any write path unique to the
DESTINATION module is silently left outside the gate.

Live instance: `createPuzzle` (src/server/actions/wordsearch.ts) has a `joinAsParticipant`
checkbox (default **true**) that crossword's `createCrossword` does not have. It inserts the
creator into `wordsearch_participants` with no audience check, so with a non-"all" audience
the creator becomes a participant who is NOT in `wordsearch_targets`:
- `getMyWordSearches` filters the puzzle out → creator loses the /quiz entry point (even for
  their own finished attempt — breaks the "орох цэгээ хэзээ ч алдахгүй" rule);
- `startWordSearchAttempt` only checks `wordsearch_participants`, never the audience, so the
  creator can still play by URL — the participants gate is the ONLY audience enforcement on
  the play path;
- `participantCount` (includes creator) vs `targetCount` (excludes creator) disagree on the
  admin detail page.

**Why:** the audience port was reviewed against the crossword diff, and crossword simply has
no auto-join, so the reviewer/author checklist never covered it.
**How to apply:** when reviewing a "copied from sibling module" feature, first diff the
destination module's action list against the source's and check every action the source does
NOT have. Same reasoning as [[pattern-new-status-blind-sibling-guards]] and
[[pattern-shared-parent-delete-guard-blind-to-new-child]]: the guard is written against a
known set, the new member is invisible to it. Fix shape: gate the local extra with the same
predicate — `if (joinAsParticipant && (audienceType === "all" || targetUserIds.includes(session.user.id)))`.
