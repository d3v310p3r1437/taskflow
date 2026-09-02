---
name: digest-minor-inert
description: Absorbed low-severity / inert / do-NOT-flag findings pulled out of MEMORY.md index to keep it small. Full detail in each named topic file.
metadata:
  type: project
---

These were moved out of the MEMORY.md index to keep it under the read limit. Each still has its own topic .md file on disk; consult it by name if the area comes up again. Grouped by "do NOT re-flag" (benign/secure) vs "known minor" (real but low-severity).

## Secure / benign — do NOT re-flag
- [[pattern-minichat-window-eviction-state]] — openWindows MAX_WINDOWS=3 eviction correct
- [[pattern-perf-eval-references-org-scoped-good]] — tasks/meeting by users.id, schedule by profile.id; mixed-id OK
- [[pattern-getmypermissions-employee-self-access]] — evaluated employee reads own eval; org+scope enforced
- [[pattern-insertafter-findindex-failsafe]] — placeInGroup siblings org+unit scoped; bad insertAfter → append
- [[pattern-selfeval-avg-non-comparable]] — dashboard gap mixes avgSelf(all) vs avgFinal(completed); per-row correct
- [[convention-okr-eval-refs-context-only]] — 7th perf-eval card display-only, score never reads it
- [[pattern-feed-reaction-allowed-emojis-shared]] — feed imports ALLOWED_EMOJIS.has() from chat; len-only gap RESOLVED

## Known minor — low severity, not worth a full index line
- [[pattern-chat-emoji-picker-no-outside-click]] — emoji popover closes only via own button/Escape/mouseLeave; 🔵
- [[pattern-chat-delete-optimistic-no-revert]] — handleDelete drops msg, on fail only toasts; saveEdit reverts correctly
- [[pattern-chat-unread-no-visibilitychange]] — tab-hidden skip ok but no refocus handler; markAsRead only in select
- [[pattern-minichat-unminimize-no-markread]] — markAsRead keyed convId; unminimize never re-fires; timers leak
- [[pattern-chat-infinite-scroll-anchor]] — loadMore anchor set in different hops; SSE append/prepend fight
- [[pattern-presence-multitab-false-offline]] — SSE cancel() always emits offline even if same user on other tab
- [[pattern-chat-global-provider-seed-race]] — provider fetch + ChatClient SSR seed race on setConversations
- [[pattern-dashboard-scope-mixed-filter]] — 2 sub-queries reuse baseWhere, 2 hand-rebuild and(); rebuilt can drop scope
- [[pattern-letters-fetchall-slice-pagination]] — full-set query + JS-slice, no SQL LIMIT; sentAt sort no id tiebreaker
- [[pattern-letters-loadmore-tab-desync]] — offset=items.length ok w/ fetch-all-slice; client filter over paged leaks
- [[pattern-bulk-optimistic-no-pending]] — RESOLVED auto-cycle pending; row-level race still open
- [[pattern-inline-image-org-level-vs-body-perparty]] — RichText inline imgs served org-only while body per-party; obscurity gap

## Batch 2 — pulled from the index 2026-09-02 (narrow scope / low severity)
- [[pattern-export-route-duplicates-action-filter]] — /api/*/export re-copies where-building; drift
- [[pattern-calendar-overlap-scope]] — leave overlap badge org-wide, not per-unit
- [[convention-child-registerno-rederive]] — child registerNo authoritative; approve skips revalidate
- [[pattern-version-tracking-shouldshow]] — daily-briefing ack.version<current; acks both at once by design
- [[pattern-position-snapshot-no-primary]] — position→user snapshot ignores isPrimary; dedup masks fan-out
- [[pattern-leave-recalc-unbounded]] — recalcLeaveEndDate Promise.all per active leave (see [[pattern-batch-read-serial-write]])
- [[pattern-recharts-hsl-var-broken]] — inline hsl(var(--token)) needs raw HSL triplet tokens
- [[pattern-rotating-filter-ignores-override]] — getRotatingPositions ignores per-shift override
- [[pattern-schedule-autocycle-race]] — two quick 24h clicks read stale matrix
- [[pattern-leavegroup-admin-promotion-nondeterministic]] — last-admin race + successor no admin check
- [[pattern-chat-edit-delete-skips-conversation-deletedat]] — 🟡 parent conv soft-delete not checked
- [[pattern-chat-emoji-no-server-allowlist]] — 🟡 len<=20 but col varchar(16); no allowlist
- [[pattern-chat-provider-missing-nosession-shell]] — no-session Header without ChatProvider throws
- [[pattern-directkey-unique-ignores-soft-delete]] — soft-deleted direct conv blocks re-create
- [[pattern-chat-loadmore-no-cancel-flag]] — cross-conversation prepend contamination
- [[pattern-chat-loadmore-cursor-empty-batch]] — empty-batch leaves loadMore stuck
- [[pattern-recipient-check-missing-org-filter]] — 🟡 getLetterById recipient subqueries omit organizationId
- [[pattern-getfeed-child-query-no-org-filter]] — 🔵 poll options/votes DiD only (kudos RESOLVED)
- [[pattern-feed-pin-over-limit-disappears]] — 🟡 pin count+update not atomic
- [[pattern-live-quiz-watchdog-signature-no-ordering]] — equality-diff not monotonic; UI can move backward
- [[pattern-live-scheduled-start-precedence]] — stale quiz-level scheduledStartAt force-starts
- [[pattern-review360-count-leak-selfview]] — 🟡 per-group submitted count visible to subject
- [[pattern-yearly-leave-stats-boundaries]] — startDate-only year filter drops cross-year leave
- [[pattern-medical-data-non-sensitive-scope]] — disability data at hr:read, not hr:read-sensitive
