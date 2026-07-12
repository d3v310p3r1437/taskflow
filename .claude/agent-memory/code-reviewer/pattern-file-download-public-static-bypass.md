---
name: pattern-file-download-public-static-bypass
description: PARTIALLY RESOLVED — private/uploads/ + auth-gated /uploads/[...path] serve route added; but 3 legacy upload actions (announcements.ts:152, my-profile.ts:234, users/orgs avatars+logos) still write to public/uploads/ so those files remain world-readable-by-URL
metadata:
  type: project
---

File repository CRITICAL (public/ static bypass) is now mostly fixed via a 2-layer change:
- `privateStorage` (src/lib/storage/index.ts) writes to `{cwd}/private/uploads/`, returns same `/uploads/...` URL.
- `src/app/uploads/[...path]/route.ts` (NEW) auth-gates serving: traversal guard → session → org-from-DB → org-isolation (fileOrgId===sessionOrgId, super-admin bypass) → HR-subfolder (`hr-docs`,`employee-photos`) needs `hr:read` → serve from private/uploads/. Repository files rejected (403), forced through `/api/files/{id}/download`.
- `proxy.ts` PUBLIC_PATHS adds `/uploads/avatars/` + `/uploads/logos/` (login-page logos need no auth).
- Repo download route reads from private/uploads now.

**STILL PUBLIC (not switched to privateStorage — grep `from "@/lib/storage"` shows `storage` import):**
- `announcements.ts:152` — legacy create path uses `storage.uploadFile(file,"announcements")` (no orgId). The NEW `announcement-file-upload.ts` is correct (privateStorage + orgId). Two code paths diverge; legacy one leaks + writes no-orgId path.
- `my-profile.ts:234` — employee self-photo uses `storage` + `{orgId}/employee-photos` → lands in PUBLIC dir. `hr-file-upload.ts:78` (uploadEmployeePhoto) correctly uses privateStorage for same folder. Two writers, one public one private.
- `users.ts` / `organizations.ts` avatars+logos still `storage` (public) — intentional (proxy whitelists them).

**Serve-route employee-photos over-gate:** photoUrl is written as users.image/avatarUrl and rendered as the avatar in header/chat/users-table for EVERYONE. Route requires `hr:read` on `employee-photos/`, so once photos move to private, non-HR users get 403 on every avatar. Functional break. Avatars belong on the public/whitelisted path (like `avatars/`), not an hr-gated one — OR the route must not gate employee-photos.

**How to apply:** finish the migration — switch announcements.ts:152 and my-profile.ts:234 to privateStorage; decide avatar/employee-photo policy (public vs hr-gated) since it's currently contradictory. Old no-orgId files (announcements/tasks pre-fix) fall into serve-route "allow any authenticated session" branch — cross-tenant read of legacy files by any logged-in user. Same class as [[pattern-storage-ext-from-client-name]].
