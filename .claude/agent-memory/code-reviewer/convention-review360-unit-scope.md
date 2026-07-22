---
name: convention-review360-unit-scope
description: review:manage:unit scope in review-cycles.ts mirrors OKR resolveOkrScope; view vs mutate split, fail-closed on primary unit
metadata:
  type: project
---

360° review модульд `review:manage:unit` нэгжийн-менежер эрх нэмэгдсэн (OKR-ийн хэв маягийг дуурайв). src/server/actions/review-cycles.ts дахь scope логик:

- `resolveReviewScope(userId, orgId)` — `resolveOkrScope`-той БАЙТ-ижил: super-admin distinct isSuperAdmin(), дараа `review:manage`(hasManage=бүх нэгж), дараа `review:manage:unit`(unitScope=getUnitScopeIds descendants), аль нь ч биш → хоосон Set (fail-closed).
- `filterUsersInScope` / `isSubjectInScope` — subject-ийн **PRIMARY unit** unitScope-д багтвал; primary-гүй ажилтан ХАСАГДАНА (fail-closed, [[pattern-unit-scope-no-primary-excluded]]).
- **VIEW vs MUTATE зөв салсан:** `canViewCycle` = hasManage | үүсгэгч | scope-доторх-subject-тэй; `canMutateCycle` = hasManage | үүсгэгч Л (start/close/removeSubject/addSubjects). Org мөчлөгийг нэгжийн менежер start/close хийж чадахгүй — сервер зөв блоклоно.
- `setReviewers`/`getReviewerSuggestions` нь canViewCycle + isSubjectInScope-оор гейтлэгдэнэ (canMutateCycle БИШ) — санаатай: reviewer томилол subject-scope, cycle-mutation биш.
- Roster: `getReviewOrgUsers` бүтэн (reviewer=дурын ажилтан, ЗӨВ); `getReviewSubjectCandidates` scope-оор шүүсэн.
- Anonymity хэвээр: review-report.ts-д зөвхөн эрхийн gate л өргөтгөсөн (isSelfView=false тул :unit менежер full manager aggregate авна), aggregate/min_responses/hidden-group логик хөндөөгүй. [[convention-review360-phase2-anonymity]]
- seed.ts/backfill: org-admin-д `review:manage`(broad) өгсөн, `review:manage:unit` ӨГӨӨГҮЙ — зөв. [[convention-unit-scoped-permission-pair]]

**Өмнөх 2 gap RESOLVED (2026-07-22 дахин хяналт):**
1. `getReviewCycles` :unit салбар одоо `scopedSubjectRows`-оор subjectCount/reviewerCount-ыг scope-subject дээр л тоолно; count leak + list↔detail зөрүү арилсан; subjCount дэд query-д own-org filter нэмэгдсэн.
2. `getReviewCycleById` `canMutate` флаг буцаадаг болсон; ReviewCycleDetailClient Start/Close/Subject-нэмэх/Trash товчнуудыг `cycle.canMutate`-аар нуудаг; UI "чадахгүйгээ нуу" зарчим сэргэсэн.

**Одоо үлдсэн жижиг санал (blocker БИШ):**
- Drift: review-report.ts `getReviewResult`-ийн :unit gate primary-unit-in-scope шалгалтыг INLINE дахин бичсэн (resolveReviewScope/filterUsersInScope-ыг import хийгээгүй; resolveReviewScope export биш). Одоогоор функцаар ижил (fail-closed адил) но хоёр газар давхардсан → ирээдүйд зөрөх эрсдэл. Checklist #8 (нэг helper). [[pattern-export-route-duplicates-action-filter]]
