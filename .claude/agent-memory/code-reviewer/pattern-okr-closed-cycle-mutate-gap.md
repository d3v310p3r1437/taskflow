---
name: pattern-okr-closed-cycle-mutate-gap
description: OKR create actions check cycle closed server-side; update/status/parent/delete/checkin do NOT — rely on UI closed flag only
metadata:
  type: project
---

server/actions/okr.ts: closed-cycle immutability серверт бүрэн хэрэгжээгүй.

- createObjective (мөр ~476) ба createKeyResult (~747) `cycle.status === "closed"` шалгаж блоклодог.
- Харин updateObjective, setObjectiveStatus, setObjectiveParent, deleteObjective, deleteKeyResult, updateKeyResult (checkin) closed cycle-ийг ШАЛГАДАГГҮЙ. loadOwnedObjective/loadOwnedKeyResult cycle status татдаггүй.
- UI (OkrTreeView `canEdit = node.canManage && !closed`) л нуудаг → CLAUDE.md "server enforces regardless" зөрчил (DiD gap). Хаагдсан мөчлөгийн зорилго/KR-ийг action шууд дуудаж засах/устгах/checkin хийх боломжтой.

**Why:** create-д шалгасан ч mutate/delete замд алгассан нь permission-UI-only footgun; Үе 2-т мөчлөг хаасны дараа тайлан царцаах ёстой бол ноцтой.
**How to apply:** Засах бол loadOwnedObjective/loadOwnedKeyResult-д cycle.status татаж, closed бол блоклох helper (эсвэл create-тэй нэгэн адил шалгалт) нэм. Related: [[convention-okr-module-baseline]].
