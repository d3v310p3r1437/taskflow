---
name: pattern-feed-orphan-media-no-cleanup
description: feed PostComposer uploads media before createPost; if createPost fails, uploaded files are never deleted (orphan storage)
metadata:
  type: project
---

Social Feed upload flow: `PostComposer.handleSubmit` (`src/app/(app)/(guarded)/feed/_components/PostComposer.tsx`) uploads each file via `uploadFeedMedia` FIRST, collecting `fileUrl`s, then calls `createPost`. If `createPost` returns `!ok` (validation/DB error) it only `toast.error`s and returns — the already-uploaded files on disk (private/uploads/feed/{orgId}/) are never deleted. `deleteFeedMedia` exists and is org-scoped but is not called on the failure path. Orphan storage accumulates.

**How to apply:** For any two-phase upload-then-persist flow, check the persist-failure path calls the delete/cleanup action for already-uploaded keys. Client-side cleanup is best-effort; a server-side createPost that received fileUrls could also verify+cleanup on its own failure.
