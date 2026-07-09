---
name: pattern-chat-emoji-no-server-allowlist
description: toggleReaction validates emoji only by length<=20 (schema col is 16!), no allowlist; arbitrary short text stored as "emoji". Rendered safely via JSX text node (no XSS)
metadata:
  type: project
---

chat toggleReaction guards emoji with `!emoji || emoji.length > 20`. But
message_reactions.emoji column is varchar(16) — a 17-20 char value passes the
action check then throws a DB length error (caught → generic "Reaction-д алдаа
гарлаа"). Length bound is inconsistent (20 vs 16). Also no allowlist: any short
string (not just emoji) can be stored and broadcast as a reaction.

Not an XSS vector: ReactionBar renders `{r.emoji}` and picker `{em}` as JSX text
children (React auto-escapes), and `content`/names are rendered as text nodes
too. No dangerouslySetInnerHTML anywhere in chat. Emoji picker is a static
hardcoded EMOJI_CATEGORIES array — safe.

**Why:** [[pattern-reaction-no-zod-enum]] already flagged the missing runtime
guard for reactionType elsewhere; chat repeats the pattern for emoji.

**How to apply:** 🟡. Align length bound to 16 and add a lightweight emoji-only
guard (e.g. Unicode emoji regex or set membership against the picker list) if
arbitrary reaction strings are a concern. XSS itself is NOT a finding here.
