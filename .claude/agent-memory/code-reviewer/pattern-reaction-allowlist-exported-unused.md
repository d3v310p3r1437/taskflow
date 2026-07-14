---
name: pattern-reaction-allowlist-exported-unused
description: feed schema exports FEED_REACTION_EMOJIS allow-list but toggleReaction only checks length, not membership
metadata:
  type: project
---

Social Feed `src/db/schema/feed.ts` exports `FEED_REACTION_EMOJIS` (8-emoji const array) + `FeedReactionEmoji` type, but `toggleReaction` in `src/server/actions/feed.ts` validates only `emoji.length <= MAX_EMOJI_LEN` (16). It never checks membership in the allow-list. Client picker offers full `EMOJI_CATEGORIES` (hundreds), so even normal use writes emojis outside the declared 8. Arbitrary <=16-char string (incl. non-emoji text) can be inserted into feed_reactions.emoji.

**Why:** Same class as [[pattern-reaction-no-zod-enum]] and [[pattern-chat-emoji-no-server-allowlist]] — chat has the same length-only gap. Feed additionally *declares* an allow-list constant it then ignores, so the fix is trivial (`FEED_REACTION_EMOJIS.includes(emoji)`).

**How to apply:** When reviewing any reaction/emoji toggle, check the action validates against a server allow-list, not just length. If an allow-list constant exists in schema, flag that it's exported-but-unused.
