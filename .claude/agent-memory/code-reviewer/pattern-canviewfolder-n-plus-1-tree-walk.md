---
name: pattern-canviewfolder-n-plus-1-tree-walk
description: RESOLVED in file-repo Phase 2 — canViewFolder is now pure in-memory (buildViewContext batch-loads all folders+folderShares+units); zero per-folder DB queries
metadata:
  type: project
---

**RESOLVED** (file-repository.ts Phase 2). The earlier N+1 was fixed exactly as suggested: `buildViewContext` now batch-loads ALL folders (id,parentId) + ALL folderShares + all orgUnits + user's units/positions in ONE Promise.all into `sharesMap`/`folderParentMap`. `canViewFolder` then walks the tree purely in-memory with **zero additional DB queries**. Manager path uses one `selectDistinct(folderId)` for the hasShares indicator, then zero per-folder queries.

**Why kept:** documents that the fail-closed inheritance walk is now O(1) DB-wise; if a future edit reintroduces a per-ancestor SELECT inside canViewFolder, that's a regression.

**How to apply:** Do NOT re-flag canViewFolder as N+1 — it is in-memory now. See [[pattern-folder-shares-inheritance-fail-closed]] for the security model (org-filtered sharesMap makes cross-org targetId inert; walk is fail-closed at root; cycle-guarded via visited Set).
