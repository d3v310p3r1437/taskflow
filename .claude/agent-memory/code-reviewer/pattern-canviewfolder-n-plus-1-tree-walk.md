---
name: pattern-canviewfolder-n-plus-1-tree-walk
description: file-repository canViewFolder walks folder tree with 1 shares-query + 1 parent-query PER ancestor PER folder in a listing loop → O(folders × depth) queries
metadata:
  type: project
---

`getFolderContents` (src/server/actions/file-repository.ts) calls `canViewFolder` in a per-folder loop for non-managers. `canViewFolder` itself loops up the folder tree issuing one `folderShares` SELECT + one `folders` parent SELECT per ancestor level.

**Why:** fail-closed inheritance model — each folder must find its nearest ancestor with explicit shares. buildViewContext already batch-loads all orgUnits + user's units/positions in one Promise.all (good), but the share/parent walk is NOT batched.

**How to apply:** At MAX_DEPTH=3 and ~200 users / 10 orgs the absolute query count is bounded (≤ folders×4), so flag as 🟡/🔵 not 🔴 — acceptable at current scale but will not survive depth or folder-count growth. Suggested fix: batch-load all folders (id,parentId) + all folderShares for the org once into maps (like buildViewContext does for units), then resolve canViewFolder purely in-memory. Note the hasShares indicator path (`getFolderShareCount`) is ALSO a per-folder query for managers — same batching fix applies.
