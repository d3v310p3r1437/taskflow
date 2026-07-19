---
name: pattern-okr-closed-cycle-mutate-gap
description: RESOLVED — OKR closed-cycle immutability now enforced server-side in ALL mutations via loadOwned* cycleStatus join
metadata:
  type: project
---

RESOLVED (commit 693cc42, verified 2026-07-19). server/actions/okr.ts closed-cycle immutability одоо серверт бүрэн хэрэгжсэн.

- loadOwnedObjective (мөр ~535) ба loadOwnedKeyResult (~706) `innerJoin(okrCycles)`-оор `cycleStatus` буцаадаг.
- Бүх 6 mutation `if (loaded.cycleStatus === "closed") return CLOSED_CYCLE_ERR` шалгадаг: updateObjective(562), setObjectiveStatus(597), setObjectiveParent(629), deleteObjective(666), updateKeyResult(807), deleteKeyResult(847). createObjective(476)/createKeyResult(758) create-үедээ мөн шалгадаг.
- Урьд байсан UI-only gap ХААГДСАН. Дахин flag хийхгүй.

**How to apply:** Ирээдүйд OKR mutation нэмбэл loadOwned* helper дуудаж cycleStatus шалгах хэвшлийг дага. Related: [[convention-okr-module-baseline]].
