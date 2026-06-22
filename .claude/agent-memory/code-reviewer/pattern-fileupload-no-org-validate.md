---
name: pattern-fileupload-no-org-validate
description: HR file-upload/delete actions skip profileId/URL org-validation — cross-tenant write/delete hole
metadata:
  type: feedback
---

HR file actions in `src/server/actions/hr-file-upload.ts` historically guarded only with `requirePermission("hr:write")` and never verified the target belongs to the session org. PARTIALLY FIXED (reviewed 2026-06-22):
- `uploadEmployeePhoto(profileId)` now org-validates the profile (super-admin bypass). OK.
- `uploadHrFile` now writes to `${orgId}/${folder}` path prefix. OK.
- `deleteHrFile(url)` now rejects if first path segment is a UUID != session org.

REMAINING GAP: the upload/delete path schemes are INCONSISTENT, so deleteHrFile's org guard is partly inert:
- `uploadEmployeePhoto` still saves to plain `"employee-photos"` (no org prefix) — so its first segment is never a UUID, and deleteHrFile's UUID check passes it through for ANY org. Cross-tenant photo delete still possible.
- `deleteHrFile` backward-compat ("first segment not UUID → allow") means EVERY legacy non-prefixed file (and all employee-photos) is deletable cross-tenant.
- No path-traversal guard on `key` (e.g. `../`) in deleteHrFile / storage.deleteFile (LocalStorageProvider does `path.join(baseDir, key)`).

**Why:** permission check alone is not tenant isolation — hr:write exists in every org. CLAUDE.md mandates "never trust client-supplied id; verify the record belongs to session org" (defense-in-depth on top of RLS). The right fix is to org-validate the OWNING ROW (profile/attachment) on delete, not infer ownership from the storage path string.

**How to apply:** flag any file action whose ownership check relies on parsing the storage path/URL rather than looking up the owning DB row's organizationId. Prefer DB-row org-equality (the `resolveProfile` + `isAuthorized` pattern the rest of HR uses). Same gap class as [[convention-org-isolation-fk]].
