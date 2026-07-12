---
name: pattern-file-repo-owner-vs-canmanage-mismatch
description: file-repository mutate actions enforce strict createdBy/uploadedBy owner check with no super-admin bypass, while UI also shows buttons to canManage users → server FORBIDDEN mismatch
metadata:
  type: project
---

file-repository.ts renameFolder/deleteFolder/deleteFolderCascade/setFolderShares/renameFile/deleteRepositoryFile guard with strict `createdBy !== session.user.id` (folders) / `uploadedBy !== session.user.id` (files). requirePermission("files:manage") returns super-admin early, but the subsequent owner equality check still blocks them — so a super-admin / files:manage admin who did NOT create the item is server-rejected on rename/delete/share.

**Why:** Phase (files owner-check) added per-item ownership so non-owners can't mutate others' files. But requirePermission already passes for any files:manage holder, and owner check has no `|| canManage`/`|| isSuperAdmin` escape hatch.

**How to apply:** UI (files-explorer.tsx) shows rename/delete/share to `folder.createdBy === currentUserId || canManage`. Server only allows owner. So a canManage non-owner sees the buttons, clicks, gets the Mongolian "Зөвхөн ... хүн" error. Decide intended policy: if admins should manage others' files, add owner-OR-canManage on server; if strictly owner-only, drop `|| canManage` from UI gating for rename/delete/share (move is already canManage on both sides and consistent). Flag any future file-repo mutate action for the same UI/server parity.
