---
name: pattern-private-uploads-serve-route
description: Sensitive uploads moved to private/uploads served via /app/uploads/[...path] auth-gated route; org-isolation + HR gate model, known gaps
metadata:
  type: project
---

Commit 0b8e2de moved all sensitive uploads out of public/ into private/uploads/, served through `src/app/uploads/[...path]/route.ts` (auth + org + permission gated). avatars/ + logos/ stay public (proxy PUBLIC_PATHS + public `storage`); everything else uses `privateStorage`.

**Why:** prior CRITICAL — repo files under public/uploads served statically w/o auth (see [[pattern-file-download-public-static-bypass]]). This is the fix.

**How to apply when reviewing upload/serve code:**
- Serve route org model: PREFIX_FIRST set (chat/letters/briefings/announcements/tasks) → orgId is segments[1]; else UUID first segment → orgId is segments[0] (HR/employee-photos). fileOrgId must === sessionOrgId unless super-admin. Old no-orgId files fail-closed (403).
- HR gate: only `hr-docs` subfolder requires `hr:read`; `employee-photos` intentionally open to all org members (avatars).
- repository/ prefix in serve route → hard 403; repo files must go through /api/files/[fileId]/download (full folder-share check).
- Storage-layer traversal: privateStorage.deleteFile does `path.join(baseDir, key)` — callers guard key for `..`/`\0`/leading-`/` BEFORE calling. New delete paths must replicate this.
- Public `storage` only legitimately used in organizations.ts (logos) + users.ts (avatars). Any privateStorage-worthy folder using public `storage` = leak.

**Known gaps found in review (not yet fixed):**
- `hr-docs` gate checks `hr:read` (org-wide) but NOT `hr:read:unit` (unit-scoped). Unit-scoped HR users get 403 on hr-docs even for their own unit's employees — over-restrictive, not a leak. Conversely no per-employee unit scoping on the file itself: any org-wide hr:read holder sees ALL org hr-docs (expected, matches list actions).
- serve route `joined.includes("//")` + `..`/`\0` guard is solid; but does NOT block backslash `\`. On Windows path.join could treat `\` as separator. Segments come from Next router already split on `/`, so a literal `\` stays inside one segment and path.join won't traverse up — low risk but worth a guard.
- announcement/briefing/letter/task/chat delete-by-url guards vary: chat + hr-file + repository re-validate orgId prefix; announcement delete only checks `..`/`\0`/leading-slash, NOT that key starts with `announcements/{sessionOrgId}/` — a user with announcement:manage could pass any key under /uploads/ and delete cross-tenant files. See file.
