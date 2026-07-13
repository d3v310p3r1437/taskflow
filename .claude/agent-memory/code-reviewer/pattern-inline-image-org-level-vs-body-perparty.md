---
name: pattern-inline-image-org-level-vs-body-perparty
description: TipTap/RichText inline images served org-level while their parent body is per-party restricted — consistency gap
metadata:
  type: project
---

RichText/TipTap inline images uploaded to `/uploads/{prefix}/{orgId}/images/...` are served by `src/app/uploads/[...path]/route.ts` with ONLY org-level auth (fileOrgId === sessionOrgId). But the body they live in is often restricted tighter (per-requester/per-assignee, per-recipient, per-membership) via the owning server action.

**Why:** attachments get a dedicated per-party serve route (e.g. /api/requests/attachments/[id] checks requester/assignee), but inline images fall back to the generic uploads route which only checks org. So a same-org third party who learns the image URL can view it even though they cannot open the request/letter/message itself.

**How to apply:** When reviewing a module that stores RichText body with restricted read access, flag inline-image serving as a 🟡 consistency gap (bounded to same-org, random-UUID filename = security-by-obscurity, not a cross-tenant leak). First seen: service-requests module (getRequestById is requester/assignee-only, but service-requests is in PREFIX_FIRST). Same shape as letters/chat if their bodies embed images. Not a 🔴 unless filenames become guessable.
