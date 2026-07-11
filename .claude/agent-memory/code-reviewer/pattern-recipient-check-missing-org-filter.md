---
name: pattern-recipient-check-missing-org-filter
description: getLetterById recipient-access subquery filters letterId+userId but omits organizationId; parent letter already org-checked so no leak, defense-in-depth gap
metadata:
  type: project
---

`getLetterById` (letters.ts) org-checks the parent letter row (`eq(letters.organizationId, orgId)`), then the recipient-access subquery filters only `letterId + userId` — no `organizationId`. Also the recipients-list and attachments queries filter by `letterId` alone.

**Why:** Not an active leak: parent letter is already confirmed to belong to orgId before these run, and letter_recipients/attachments FK to that letter. But it diverges from the project rule "every query filtered by organization_id" and is fragile if the parent guard is ever refactored away. Same shape as [[pattern-unituser-query-no-org-filter]] (defense-in-depth, relies on upstream validate).

**How to apply:** 🟡 add `eq(letterRecipients.organizationId, orgId)` to the access + list subqueries for consistency; don't flag as a security hole. Contrast: `getReceivedLetters`/`getUnreadLetterCount` DO include the org filter correctly.
