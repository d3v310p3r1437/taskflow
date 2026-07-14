---
name: convention-org-values-crud-scope
description: org_values CRUD org-scope pattern — update/reorder use AND(id, orgId) in WHERE so wrong-org ids silently no-op; kudos validates value isActive+org
metadata:
  type: project
---

Feed Үе 2 (kudos + org_values) org-isolation baseline — validated secure.

- `org-values.ts` mutations (create/update/toggle/reorder) all `requirePermission("values:manage")` + `getSessionOrgId()` (org from session, never client).
- update: `.where(and(eq(id), eq(organizationId, orgId)))` + `if(!row)` guard → wrong-org id returns "олдсонгүй", no leak.
- toggle: SELECT-then-check `current.organizationId !== orgId` before UPDATE.
- reorderOrgValues: tx loop, each UPDATE has `and(eq(id), eq(organizationId, orgId))` → foreign ids silently skipped (fail-closed). Correct.
- createKudos: value validated `and(eq(id), eq(orgId), eq(isActive,true))`; recipients validated `inArray(ids) + eq(orgId) + eq(isActive) + ne(self)`; empty validUsers → error. Self-kudos blocked in BOTH cleanRecipientIds filter AND SQL `ne(users.id, session.user.id)`.

**Why:** two-layer org+self guards are the project's DiD norm; this module follows it fully.
**How to apply:** do NOT flag these as gaps. See [[pattern-feed-media-no-org-guard-on-read]] for the one real DiD gap in getFeed.
