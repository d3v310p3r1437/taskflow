---
name: pattern-folder-shares-inheritance-fail-closed
description: file repository visibility = folder_shares targeting (user/position/unit) inherited up the tree, fail-closed at root; unit target matches if user's assigned unit is in target-unit subtree
metadata:
  type: project
---

File-repository access model (src/server/actions/file-repository.ts, schema src/db/schema/files.ts folderShares):
- Non-managers (no `files:manage`/`*`) see a folder only if `canViewFolder` finds the nearest ancestor-or-self with explicit `folder_shares` AND the user is covered.
- 0 shares up to root = invisible (fail-closed). Managers see everything.
- Target types: "user" (targetId=users.id), "position" (targetId=positions.id, matched vs user's userOrgUnits.positionId set), "unit" (targetId=orgUnits.id, matched if ANY of user's assigned units is in the target unit's SUBTREE via BFS on unitChildMap).

**Why:** intentional design — targeting on an ancestor governs all descendants; unit targeting is hierarchical (target a department → all its sub-units' members see it).

**How to apply:** When reviewing file-repo access changes verify (1) org filter present on every folderShares/folders query — currently all have `eq(organizationId, orgId)`; (2) unit subtree BFS uses unitChildMap built from org-scoped orgUnits only (it does); (3) the "governing folder found but user not covered → return false" early-exit is preserved (stops inheritance climb correctly). This is the validated-secure baseline for org isolation here. Related [[pattern-canviewfolder-n-plus-1-tree-walk]].
