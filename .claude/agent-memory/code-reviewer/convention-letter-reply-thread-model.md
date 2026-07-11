---
name: convention-letter-reply-thread-model
description: Letters Phase 2 reply threading — per-recipient thread isolation, sender-sees-all vs recipient-sees-own WHERE, notify both directions, secure baseline
metadata:
  type: project
---

Letters Phase 2 (letter_replies) threading model. Each letter has N private 1:1 threads, one per recipient (keyed by letter_replies.thread_recipient_id). Sender participates in every thread; each recipient sees only their own.

**Access rules (getLetterById + sendLetterReply in src/server/actions/letters.ts):**
- getLetterById replies WHERE: isSender ? eq(letterId) : and(eq(letterId), eq(threadRecipientId, session.user.id)). Correct — recipient cannot read another recipient's thread.
- sendLetterReply: recipient path forces resolvedThreadRecipientId = session.user.id (never client value); sender path requires threadRecipientId AND verifies it via letterRecipients lookup scoped by letterId+orgId. Third party (neither) is rejected in both branches. Secure.
- read_at auto-update guarded by `if (!isSender)` block — sender opening own letter never marks read. Correct.
- recipients[] (with readAt) only queried when isSender, else Promise.resolve([]). UI gates LetterRecipientsSection behind letter.isSender. Correct.
- notify both directions present: sender-reply notifies thread recipient; recipient-reply notifies letter.senderId. Correct.

**Why:** multi-tenant + per-recipient privacy is the core security property of this module.
**How to apply:** when reviewing letter changes, the load-bearing invariant is the replies WHERE clause and the forced thread_recipient_id on the recipient path. Do not flag these as bugs — they are the validated-secure baseline. See [[pattern-letter-body-render-no-sanitize]] (body now sanitized via RichTextContent, resolved).

**Known minor gaps (not yet fixed):** reply body has no Zod/length validation (raw string, only .trim(), text col unbounded); recipients query inside isSender branch omits organizationId filter (parent letter already org-checked, so defense-in-depth only). See [[pattern-recipient-check-missing-org-filter]] for the same defense-in-depth org-filter-omission pattern.
