---
name: convention-okr-phase2-baseline
description: OKR Үе 2 (auto-KR progress + report + :unit manager) secure baseline — what's verified solid, do NOT re-flag
metadata:
  type: project
---

OKR Үе 2 = автомат KR ахиц (KPI метрикээс), 3-түвшний тайлан, okr:manage:unit нэгжийн менежер эрх. Reviewed 2026-07-19, verified solid against KPI Үе 2 standard.

**Why:** Энэ модуль KPI Үе 2-ийн [[pattern-kpi-report-n-plus-1]] / [[convention-kpi-single-batch-parity]] загварыг давтдаг тул тэр стандартаар хянана.

**How to apply:** Дараах зүйлсийг дахин flag хийхгүй — verify зөв:
- `src/lib/okr/auto-progress.ts` `resolveAutoKrValues` нь `buildUsersMetricResolver` (KPI)-г дахин ашиглана. Query тоо ≤5 + 2 (units, employeeId), хэрэглэгчийн тооноос хамааралгүй. N+1 байхгүй.
- Aggregation: `def.unit==="count"` → нийлбэр, бусад → дундаж (null members шүүгдэнэ). count метрик `?? 0` → хэзээ ч null биш; percent бүх member null → KR null → "—". Fail-safe зөв.
- Primary unit сонголт: employeeProfiles LEFT JOIN userOrgUnits(isPrimary=true) orderBy orgUnitId first-wins — compute.ts computeUsersKpi-тэй parity. profileStatus="active" шүүлт нэмсэн нь OKR-ийн зориуд (идэвхтэй ажилтны нэгтгэл), parity зөрчил биш.
- Super-admin: `resolveOkrScope` БОЛОН `getOkrReport` хоёул ЯЛГААТАЙ `isSuperAdmin(userId)` ашиглана (requireAnyPermission implicit "broad-absent"-д найдаагүй). :unit fail-closed (unitScope хоосон → эрхгүй / emptyReport).
- `canManageObjective`: user→owner-only (super-admin ч user-objective засахгүй, зориуд), unit→hasManage||unitScope.has, org→hasManage. createObjective unit-д :unit scope шалгана.
- `updateKeyResult` (checkin) source==="auto" бол татгалзана. `editKeyResult` (config) auto-г засахыг зөвшөөрнө (currentValue ignored/recomputed).
- Tenant: бүх query organizationId шүүнэ; getOkrReport unit-subquery userOrgUnits (org багана байхгүй) ownerIds нь org-scoped tree-ээс гарсанд найдана — known DiD [[pattern-unituser-query-no-org-filter]], аюулгүй.

**Minor notes (already logged, low priority):**
- getOkrReport scope resolution нь resolveOkrScope-оос ТУСДАА (hr:read-д org scope нэмнэ). scopeForTree.hasManage=hasOrg тул hr:read хэрэглэгч loadTree дотор canManage=true авна — гэхдээ report зөвхөн aggregate буцаадаг тул inert (latent footgun).
- Percent метрик unweighted average (member тус бүрийн cohort хэмжээгээр жигнэдэггүй) — design choice, KPI-тэй адил.
- Report recharts inline hex (#22c55e гм) — project-д зөвшөөрөгдсөн [[pattern-recharts-hsl-var-broken]].
