---
name: pattern-feed-auto-tz-mix-duplicate
description: feed-auto celebration mixes local getMonth/getDate with UTC toISOString for eventDate dedup key; duplicate posts on UTC+8 servers
metadata:
  type: project
---

`checkAutoFeedPosts` (src/server/actions/feed-auto.ts) detects birthdays/anniversaries using JS LOCAL time (`now.getMonth()+1`, `now.getDate()`) and SQL `EXTRACT`/`CURRENT_DATE`, but builds the dedup key `eventDate` and the in-memory `orgDailyCache` key from UTC (`new Date().toISOString().slice(0,10)`).

**Why:** On a non-UTC runtime (Mongolia = Asia/Ulaanbaatar, UTC+8 — the target market), near local midnight the same birthday is detected under two different UTC `eventDate` values on the same local day. The `feed_auto_posts_dedup_idx` unique key includes `eventDate`, so the two inserts have different keys → dedup does NOT fire → the celebration is posted twice. The in-memory guard also flips (keyed on UTC day) so it re-runs.

**How to apply:** When reviewing feed-auto or any date-only dedup, flag mixing local `getMonth/getDate` with UTC `toISOString` slicing. All three (detection, eventDate, cache key) must share one timezone basis. Related: [[pattern-date-only-string-tz-shift]]. Only manifests when process TZ != UTC (Vercel=UTC is safe; self-hosted MN server is not).
