---
name: pattern-richtext-html-xss
description: RichText HTML is now sanitized via src/lib/sanitize.ts (DOMPurify) on both write and render
metadata:
  type: project
---

The daily-briefing module introduced a RichTextEditor (TipTap) whose `getHTML()` output is stored in
`org_vision.vision_content` / `mission_content` and `safety_briefings.content`, then rendered in
`RichTextContent.tsx`. As of the briefing review, sanitization is now in place:
- `src/lib/sanitize.ts` exports `sanitizeHtml()` using `isomorphic-dompurify` with a tag/attr allowlist
  (TipTap StarterKit + Image + TextAlign tags; allows class/style for text-align).
- Defense in depth: server actions (`upsertVision`, `upsertSafetyBriefing`) sanitize ON WRITE, and
  `RichTextContent` sanitizes again ON RENDER before `dangerouslySetInnerHTML`.

**Why:** Content is authored by `organizations:update` / `safety:manage` holders but shown to EVERY
user in the org/unit, so a compromised admin = stored XSS. The double-sanitize closes that.

**How to apply:** For any NEW rich-text/HTML feature, reuse `sanitizeHtml` from `@/lib/sanitize` on
both write and render — do not introduce a second sanitizer. Watch one residual gap: the allowlist
permits `<a href>` and `<a target>` without forcing `rel="noopener"` (reverse-tabnabbing); minor.
Image `src` allows any URL/data: URI (DOMPurify blocks `javascript:`). Related: [[pattern-version-tracking-shouldshow]].
