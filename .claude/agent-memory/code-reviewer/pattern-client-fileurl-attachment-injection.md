---
name: pattern-client-fileurl-attachment-injection
description: create actions insert client-supplied attachment fileUrl with no prefix/org validation — cross-tenant fileUrl injection
metadata:
  type: project
---

Create/upsert actions that accept an `attachments[]` array from the client and insert `fileUrl` verbatim (stamping `organizationId` = session org on the row) never validate that each `fileUrl` actually points into `/uploads/{module}/{orgId}/`. A caller can pass any path (another org's or another record's file); the new attachment row then carries the caller's org, so the per-org serve route will happily serve it.

**Why:** upload actions return a server-generated URL, but the create action trusts whatever the form re-submits. Only random-UUID filenames (obscurity) prevent a real cross-tenant read today.

**How to apply:** In any create action with a client `attachments[]`, check `a.fileUrl.startsWith(\`/uploads/{module}/${orgId}/\`)` before insert; reject otherwise. First seen: createRequest in server/actions/service-requests.ts:143-154. Related to [[pattern-storage-ext-from-client-name]] and [[convention-org-isolation-fk]] (client FK/URL must be org-revalidated).
