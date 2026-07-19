---
name: convention-okr-module-baseline
description: OKR Үе 1 baseline — org-isolation, canManageObjective level model, validateParent cycle-guard all solid; do NOT re-flag core
metadata:
  type: project
---

OKR модуль (Үе 1) — server/actions/okr.ts, lib/okr/progress.ts, db/schema/okr.ts.

Secure baseline (do NOT re-flag on future OKR reviews):
- Org isolation: бүх cycle/objective/kr/checkin query+mutate `organizationId`-ыг session-ээс (`getSessionOrgId`) уншиж AND-филтэрлэдэг. Client orgId хэзээ ч авдаггүй.
- Permission model: `canManageObjective(obj, userId, hasManage)` — level=user бол `ownerUserId===userId`, unit/org бол `okr:manage` (hasManage = perms includes `*`|`okr:manage`). Үе 2-т :unit manager нэмэгдэнэ.
  - createObjective: level=user → ownerUserId=session (өөр хүнд үүсгэж чадахгүй); unit/org → hasManage шаардана. Privilege escalation алга.
  - loadOwnedObjective / loadOwnedKeyResult (KR-ийг эзэн objective-оор) бүх update/status/parent/delete/checkin-д эрх шалгадаг.
  - Read (getOkrCycles/getOkrTree/getMyOkr/getKeyResultCheckins) бүх ажилтанд нээлттэй — зориудаар (ил тод OKR).
- validateParent: parent энэ org+cycle, self-parent хориг, OKR_LEVEL_RANK[parent] < [child] түвшин шалгалт (org parent авахгүй), удам chain-walk cycle guard `seen` set-тэй. Create үед childId дамжуулахгүй (циклгүй), setParent үед дамжуулна. Зөв.
- updateKeyResult: currentValue update + checkin insert `db.transaction()` дотор. Зөв.
- writeAuditLog бүх mutation-д (void, tx-ийн гадна, actorName-тай). revalidatePath("/okr","/okr/my","/okr/manage") зөв.
- progress.ts fail-safe: keyResultProgress target===start→null (0-д хуваахгүй), binary current>=target&&target>start, capped 0-100, буурах зорилт (target<start) зөв ажиллана. objectiveProgress: KR дундаж → байхгүй бол дэд O дундаж (cancelled хассан) → null.
- getOkrTree N+1-гүй: objectives→krs(inArray)→checkin count(groupBy)→users/units(inArray) цөөн query, мод JS-д угсарна.
- Seed/backfill/default-roles: okr:manage идемпотент нэмэгдсэн (onConflictDoNothing). Sidebar /okr,/okr/my permission-гүй (нээлттэй), /okr/manage okr:manage-тай.

**Why:** Үе 1 хяналтаар core бүхэлдээ найдвартай гарсан; давхар шалгалт цаг үрэхээс сэргийлнэ.
**How to apply:** OKR Үе 2+ хянахдаа зөвхөн ШИНЭ код + [[pattern-okr-closed-cycle-mutate-gap]]-д төвлөр.
