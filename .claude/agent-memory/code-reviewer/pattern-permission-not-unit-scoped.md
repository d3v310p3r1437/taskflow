---
name: pattern-permission-not-unit-scoped
description: getMyPermissions returns flat key list, ignoring user_roles.org_unit_id; unit-scoping must be done manually in each action
metadata:
  type: project
---

`getMyPermissions()` (src/lib/rbac/index.ts:76) буцаадаг нь зүгээр л permission key-уудын flat жагсаалт. `user_roles.org_unit_id` (scoped permission) -ийг УГ ЯЛГАДАГГҮЙ.

**Why:** Permission context-ийг UI-д нэг удаа татаж PermissionsProvider-т дамжуулдаг; key-level шалгалт хийдэг, нэгж-level биш.

**How to apply:** Хэрэв action нь нэгж-level scope шаардлагатай бол (жишээ нь safety:manage зөвхөн өөрийн удирдах нэгж), permission key байгаа эсэхийг шалгахаас гадна `userOrgUnits.isManager = true`-аар нэгжийн жагсаалтыг гараар тооцох ёстой. daily-briefing.ts getBriefingReport үүнийг зөв хийсэн: hr:read → бүх org, эс бөгөөс managed units. Холбоотой [[convention-org-isolation-fk]].
