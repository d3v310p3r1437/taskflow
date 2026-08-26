---
name: pattern-medical-data-non-sensitive-scope
description: Disability medical records gated at hr:read (getReadScope) not hr:read-sensitive like legal records
metadata:
  type: project
---

In src/server/actions/employee-extra.ts, `listDisabilityRecords` uses `getReadScope()` (hr:read OR children:read:unit) and mutations use `getWriteScope()` (hr:write). But `employeeDisabilityRecords` stores medical data (diseaseName, diseaseCode, percentage).

**Why this is worth flagging:** the comparable-sensitivity module `employeeLegalRecords` deliberately gates BOTH read and write behind `getSensitiveReadScope()` (hr:read-sensitive). Health data is a special PII category. `getReadScope()` also accepts `children:read:unit`-only users, so someone meant to see only children data can fetch org-wide medical diagnoses via the server action directly. Page.tsx gates the UI on `canWrite`, which is stricter — but the server read is the exposed surface (DiD gap).

**How to apply:** when reviewing new employee-extra sub-modules that hold health/legal/disciplinary data, check whether they should use `getSensitiveReadScope` (hr:read-sensitive) instead of `getReadScope`/`getWriteScope`. Follows the [[convention-hr-org-scope-helpers]] family. Recommend to user; it's a policy call, not an auto-fix.
