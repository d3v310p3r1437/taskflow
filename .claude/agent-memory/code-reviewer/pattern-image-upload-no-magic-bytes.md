---
name: pattern-image-upload-no-magic-bytes
description: RichText image-upload actions (announcement-file, letter-image) trust file.type only; no magic-bytes or extension check like chat-upload has
metadata:
  type: project
---

Image/file upload server actions diverge on content verification depth:
- `chat-upload.ts` — full defense: MIME allowlist + extension/MIME match + magic-bytes (`checkMagicBytes`) + `sanitizeFileName`. On-disk ext still from client name (see [[pattern-chat-upload-ext-from-clientname]]).
- `announcement-file-upload.ts` — MIME allowlist only, no magic bytes, no ext check.
- `letter-image-upload.ts` (Letters Үе 1) — MIME allowlist only, same gap as announcements.

**Why:** `file.type` is client-controlled; an attacker can rename `evil.html`/`evil.svg` with a spoofed `image/png` type. Magic-bytes is the only content-level guard. Not always exploitable (served from /uploads, not executed) but the inconsistency is the smell.

**How to apply:** New upload actions should match chat-upload's depth (magic bytes + ext match). Flag MIME-type-only checks as 🟡. Note letter/announcement image folders accept `image/svg`? — check; SVG in allowlist + inline render = real XSS.
