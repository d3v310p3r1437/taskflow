---
name: archive-resolved
description: Index of RESOLVED / inert code-review findings — folded out of MEMORY.md to keep the index lean. Detail lives in each linked file.
metadata:
  type: project
---

These findings were fixed or proven inert. Kept for history; do NOT re-flag the underlying issues. Read the linked file only if a regression is suspected in that area.

- [[pattern-fileupload-no-org-validate]] — RESOLVED Group A: HR file-upload now DB profile org-check + fail-closed file-key guard.
- [[pattern-listfor-hr-client-orgid]] — RESOLVED Group A: effectiveOrgId = sessionOrg ?? clientOrg.
- [[pattern-meeting-recipient-resolution-n-plus-1]] — RESOLVED: addAssignment+addTargets batch via two inArray queries.
- [[pattern-reaction-allowlist-exported-unused]] — RESOLVED: superseded by [[pattern-feed-reaction-allowed-emojis-shared]] (ALLOWED_EMOJIS.has()).
- [[pattern-survey-targets-no-org-validate]] — RESOLVED Phase 2: resolveSurveyTargets org-validates create+update.
- [[pattern-kpi-report-n-plus-1]] — RESOLVED Phase 2: getKpiReport uses computeUsersKpi batch (≤5 grouped).
- [[pattern-okr-closed-cycle-mutate-gap]] — RESOLVED: all 6 OKR mutations check loaded.cycleStatus==="closed".
- [[pattern-canviewfolder-n-plus-1-tree-walk]] — RESOLVED Phase 2: batch-loads folders+shares; setFolderShares targetId not org-validated but inert.
