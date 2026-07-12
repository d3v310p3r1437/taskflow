---
name: pattern-file-download-public-static-bypass
description: file-repo stores under public/uploads/repository/{orgId}/ so Next serves files statically WITHOUT auth; the guarded /api/files/[id]/download route is bypassable by using fileUrl directly (img src, PDF anchor, or guessed URL)
metadata:
  type: project
---

File repository (src/lib/storage/local.ts → public/uploads/repository/{orgId}/{uuid}.ext, baseUrl "/uploads"). Next.js serves everything under `public/` as static assets with NO session/org/canViewFolder check.

The download route `src/app/api/files/[fileId]/download/route.ts` does the full guard chain (session → org match → files:manage OR canViewFolder → path-prefix), but it is **bypassable**:
- `file-preview-dialog.tsx` uses `<img src={file.fileUrl}>` and PDF `<a href={file.fileUrl}>` — hits `/uploads/...` static path, zero auth.
- `getFolderContents` and `searchFiles` return `fileUrl` to the client, so any authenticated user (even one who fails canViewFolder) receives the raw static URL for files they cannot see.
- URLs are random UUIDs so not trivially guessable, but they leak via the two paths above and via revalidation/caches; security must not rely on URL secrecy.

**Why kept:** the entire per-folder fail-closed access model + download-route guard is defeated by the storage location. This is the load-bearing finding for file-repo security. Same class as [[pattern-storage-ext-from-client-name]] (storage layer undermines action-layer guarantees).

**How to apply:** Real fix = move repository files OUT of public/ (e.g. a non-served dir) and force ALL access through the guarded route; stop returning fileUrl to the client, return only the fileId and build `/api/files/{id}/download` (+ an inline `?disposition=inline` variant for preview). Until then, treat any file-repo access-control review as moot — the data is world-readable to any logged-in user with the URL. NOTE: same public/ exposure likely affects hr-docs, briefings, avatars, logos, tasks dirs — but those may be intentionally less sensitive.
