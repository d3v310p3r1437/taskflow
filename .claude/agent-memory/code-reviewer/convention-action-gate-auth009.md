---
name: convention-action-gate-auth009
description: AUTH-009 (4.2a) server-action gate for on-leave/compliance users — allowWhileGated marks, phase detection, and the MPA (no Next-Action header) bypass found in review
metadata:
  type: project
---

4.2a (commit d40146f, 2026-11-18): requireSession → assertActionAllowed gates every server action for
leave/compliance-gated users unless the action calls allowWhileGated("self"|"quiz") as first statement.
Detection in src/lib/rbac/action-gate.ts: request store type 'request' + phase 'action' + `next-action` header.

Open finding (🔴 at review time): the header requirement lets a forged **MPA action** through —
multipart POST without Next-Action header, form field `$ACTION_ID_<id>` (args = formData) or
`$ACTION_REF_n` + `$ACTION_n:0` bound metadata (arbitrary args). Next 16.4.5 action-handler.js runs it via
executeActionAndPrepareForRender (phase 'action'), header absent → gate open. Better discriminator:
`actionAsyncStorage.getStore()` → `{isAction:true}` for page actions, `{isAppRoute:true}` for route handlers;
MPA HTML render (phase may stay 'action' if no revalidate) runs outside that store.

**Why:** e2e only forges fetch actions (text/plain + header), so the MPA path is untested.
**How to apply:** on any follow-up to action-gate.ts, check MPA path is covered + tested; don't re-flag
chat-group admin marks (policy) or route handlers (/api/uploads) being ungated (by design). See [[pattern-leave-guard-on-leave-only]].
