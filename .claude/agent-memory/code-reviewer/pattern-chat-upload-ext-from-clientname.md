---
name: pattern-chat-upload-ext-from-clientname
description: LocalStorageProvider.uploadFile derives stored file extension from raw file.name (unsanitized) — traversal/double-ext risk lives in storage layer, not the caller
metadata:
  type: project
---

chat-upload.ts sanitizes `fileName` for the DB record but passes the ORIGINAL `File` to `storage.uploadFile`. LocalStorageProvider (src/lib/storage/local.ts) builds the on-disk name as `${randomUUID()}.${file.name.split(".").pop()}` — extension taken from the raw client name, never validated. The upload action's ext/MIME/magic-byte checks gate the DB row and the response, but the persisted filename ext is uncontrolled (e.g. `..%2f`, multi-dot, `.php`). Low impact under /uploads static serving, but the validation in the action does NOT protect the stored artifact.

**Why:** storage provider is generic and trusts caller; caller trusts provider to sanitize. Neither does for the ext.

**How to apply:** when reviewing file-upload actions, check the ext used for the STORED name (in the storage provider), not just the validation in the action. Recommend deriving stored ext from the validated allow-list MIME, not `file.name`.
