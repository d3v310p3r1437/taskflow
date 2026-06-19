---
name: pattern-unituser-query-no-org-filter
description: unit→user resolution queries filter only on orgUnitId/isPrimary and skip an own org filter, relying on a prior unitId org-validation upstream
metadata:
  type: feedback
---

Dashboard / aggregation action-ууд `unitId`-аас хариуцагч хэрэглэгчдийг тогтоохдоо `userOrgUnits`-ийг зөвхөн `orgUnitId` + `isPrimary`-аар шүүж, өөрийн query дотроо org-фильтр (`users.organizationId = orgId`) тавьдаггүй. Аюулгүй байдал нь дээд талд хийсэн "unitId org-ийн units жагсаалттай тулгах" шалгалт дээр л найддаг.

**Why:** TaskFlow multi-tenant, CLAUDE.md дүрэм: client-supplied утгыг DB фильтрт org-scope шалгалтгүй ашиглах ёсгүй (defense-in-depth on top of RLS). unitId-ийн дээд талын validate нь зөрчлийг далдалдаг ч query өөрөө бие даан org-аюулгүй биш — upstream шалгалт устах/өөрчлөгдөхөд чимээгүй cross-org алдагдал үүснэ. Энэ нь [[convention-conflict-check-orgunit-scope]], [[pattern-orgunit-filter-via-leftjoin]], [[convention-org-isolation-fk]]-тэй ижил гэр бүлийн давтагдах зөрчил.

**Анх олдсон газар (2026-06-19):** `getMeetingDashboard` (src/server/actions/meetings.ts) — `unitUserIds` query (orgUnitId+isPrimary, org-фильтргүй) болон `perfUsers` query (`inArray(users.id, perfIds)`, org-фильтргүй; perfIds нь org-scoped meeting join-оос гаралтай тул практик дээр цэвэр). unitId өөрөө дээд талд org-validate хийгдсэн (units.some). Бодит алдагдал ОДООГООР байхгүй, зөвхөн defense-in-depth сул тал.

**How to apply:** Dashboard/aggregation/report action хянахдаа `userOrgUnits`-ээс userId татдаг query бүрт `innerJoin(users) + eq(users.organizationId, orgId)` байгаа эсэхийг шалга. `inArray(users.id, ids)` хэлбэрийн нэмэлт user lookup-д ids нь org-цэвэр эсэхийг батлаад, эргэлзвэл `eq(users.organizationId, orgId)` нэмэхийг санал болго.
