---
name: pattern-letter-body-render-no-sanitize
description: letters/[id] renders letter.body via raw dangerouslySetInnerHTML instead of RichTextContent/sanitizeHtml; XSS on render
metadata:
  type: project
---

Letters Үе 1 detail page (`src/app/(app)/(guarded)/letters/[id]/page.tsx`) renders TipTap HTML with a raw `dangerouslySetInnerHTML={{ __html: letter.body }}` — no sanitize.

**Why:** Repo canon ([[pattern-richtext-html-xss]]) is sanitize on write AND on render. Announcements store content raw and sanitize only at render via `<RichTextContent>` (which wraps `sanitizeHtml` from `src/lib/sanitize.ts`). Letters skips both: sendLetter stores body raw AND the detail page bypasses RichTextContent. Stored self-XSS: any authenticated sender can craft body HTML that executes in every recipient's browser.

**How to apply:** For any new module rendering rich-text/TipTap HTML, require `<RichTextContent html={...}>` (or an explicit `sanitizeHtml()` call) at the render site. Flag raw `dangerouslySetInnerHTML` on user-supplied HTML as 🔴. sendLetter should also sanitize body before insert for defense-in-depth.
