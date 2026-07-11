---
name: pattern-storage-ext-from-client-name
description: LocalStorageProvider derives on-disk file extension from raw client file.name; action sanitizes DB name only, not the stored ext
metadata:
  type: project
---

Upload actions sanitize the *display name* stored in the DB (`repositoryFiles.name`),
but the on-disk filename comes from `LocalStorageProvider.uploadFile`, which does
`ext = file.name.split(".").pop()` on the RAW client name — the action's sanitization
never reaches the physical file.

Path is `{uuid}.{ext}` under `repository/{orgId}/`, so no traversal (uuid prefix,
server-controlled folder). But `ext` is unvalidated: a client can force `.svg`, `.html`,
`.php` etc. Files are served from `public/uploads/` as static assets → stored `.svg`/`.html`
is a stored-XSS vector when opened same-origin (download link uses target=_blank, but the
URL is directly reachable).

**How to apply:** when reviewing uploads, check the STORAGE layer ext handling, not just
the action's name sanitize. file-repository accepts all types with no allowlist. Contrast
[[pattern-chat-upload-ext-from-clientname]] (same root cause in chat) and
[[pattern-image-upload-no-magic-bytes]]. Recommend ext allowlist or forcing a safe ext /
Content-Disposition. 🟡 (no magic-bytes check either).
