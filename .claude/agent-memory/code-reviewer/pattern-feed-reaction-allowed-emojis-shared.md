---
name: pattern-feed-reaction-allowed-emojis-shared
description: feed toggleReaction now validates emoji via ALLOWED_EMOJIS.has() imported from chat emoji-categories — supersedes earlier length-only gap
metadata:
  type: project
---

feed.ts toggleReaction: `if (!emoji || !ALLOWED_EMOJIS.has(emoji)) return error`. ALLOWED_EMOJIS imported from `chat/_components/emoji-categories`. Server-side allowlist now enforced.

Supersedes [[pattern-reaction-allowlist-exported-unused]] (which reported length<=16 only). Do NOT re-flag arbitrary-emoji insertion for feed reactions.
