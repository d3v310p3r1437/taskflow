---
name: pattern-richtext-html-xss
description: RichText HTML is now sanitized via src/lib/sanitize.ts (DOMPurify) on both write and render
metadata:
  type: project
---

The daily-briefing module introduced a RichTextEditor (TipTap) whose `getHTML()` output is stored in
`org_vision.vision_content` / `mission_content` and `safety_briefings.content`, then rendered in
`RichTextContent.tsx`. As of the briefing review, sanitization is now in place:
- `src/lib/sanitize.ts` exports `sanitizeHtml()` using `isomorphic-dompurify` with a tag/attr allowlist.
  Now also allows `span`/`mark` (Color/Highlight) and runs an `afterSanitizeAttributes` hook that
  filters the `style` attribute by PROPERTY NAME (split on `;`, prop before `:`) against an allowlist
  of `color,background-color,width,height,text-align`. Also forces `rel="noopener noreferrer"` on
  `a[target=_blank]`. Empty filtered style → attribute removed.
- Defense in depth: server actions (`upsertVision`, `upsertSafetyBriefing`) sanitize ON WRITE, and
  `RichTextContent` sanitizes again ON RENDER before `dangerouslySetInnerHTML`.

**Residual gap (sanitize.ts):** the style filter checks the property NAME only, never the VALUE. So
`color: expression(...)` or `background-color: url(javascript:...)` survive the allowlist. No practical
exploit on modern browsers (expression() is IE-only; url() in color/bg-color is inert — only resource
props like background-image fetch URLs, and those aren't allowlisted). Still a defense-in-depth gap —
recommend adding a value regex `/url\s*\(|expression\s*\(|javascript:/` reject in the same filter.
RichTextEditor itself does NOT sanitize client-side (img src, uploaded URL, color hex inserted raw) —
all protection lives in the render-time `sanitizeHtml`. Architecture relies on render-time, not write-time, sanitize.

**Why:** Content is authored by `organizations:update` / `safety:manage` holders but shown to EVERY
user in the org/unit, so a compromised admin = stored XSS. The double-sanitize closes that.

**How to apply:** For any NEW rich-text/HTML feature, reuse `sanitizeHtml` from `@/lib/sanitize` on
both write and render — do not introduce a second sanitizer. Watch one residual gap: the allowlist
permits `<a href>` and `<a target>` without forcing `rel="noopener"` (reverse-tabnabbing); minor.
Image `src` allows any URL/data: URI (DOMPurify blocks `javascript:`). Related: [[pattern-version-tracking-shouldshow]].
