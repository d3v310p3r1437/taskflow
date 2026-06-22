---
name: convention-hr-org-scope-helpers
description: Group A fix — standard org-scope guard pattern for HR actions (getReadScope/getWriteScope/isAuthorized/resolveProfile) and fail-closed file-key org checks
metadata:
  type: feedback
---

The Group A cross-tenant fixes established a reusable secure pattern for HR server actions. Treat these as the validated baseline — flag deviations, not the pattern itself.

**Why:** Earlier HR actions trusted client-supplied organizationId / FK ids without re-validating against session org (see [[convention-org-isolation-fk]], [[pattern-fileupload-no-org-validate]], [[pattern-listfor-hr-client-orgid]]). Group A closed these.

**How to apply:** When reviewing HR (and similar multi-tenant) actions, confirm they follow:

- `getReadScope()` / `getWriteScope()` in src/server/actions/employee-employment.ts: call requirePermission, then `orgId = superAdmin ? null : await getSessionOrgId()`. orgId=null means "no org filter" (super-admin only).
- `resolveProfile(profileId)` fetches `{orgId, userId}` from DB — never trust client org.
- `isAuthorized(profileOrgId, sessionOrgId)` = `sessionOrgId === null || profileOrgId === sessionOrgId`. Regular user mismatch → reject; super-admin (null) → allowed.
- list helpers: `effectiveOrgId = orgId ?? clientOrganizationId`. Regular user's session org ALWAYS wins (client param ignored); super-admin falls back to client param. This is secure ONLY because session org takes precedence for non-super-admins.
- File-key org check (deleteHrFile, hr-file-upload.ts): extract first path segment, require UUID match via UUID_RE, reject non-UUID first segment (fail-closed for old-format files), reject `..` / `\0` / leading `/`. Super-admin bypasses org-equality but NOT the path-traversal guard.

Note: getSessionOrgId() reads org from DB by session user id — correct server-side source, never a client param.
