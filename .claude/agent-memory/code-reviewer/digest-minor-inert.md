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
