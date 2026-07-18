---
name: convention-review360-baseline
description: Review 360 module Phase 1 (competencies + cycles/subjects/reviewers) org-isolation + status-machine secure baseline
metadata:
  type: project
---

Review 360 (360° санал) — separate layer from performance_evaluations. Phase 1 = competency CRUD + cycle/subject/reviewer assignment (no feedback-giving, that is Phase 2).

Tables (src/db/schema/review360.ts): review_competencies (org-level), review_cycles (status draft|active|closed, min_responses anonymity threshold), review_subjects UNIQUE(cycle_id, subject_user_id), review_assignments UNIQUE(subject_id, reviewer_user_id) — ONE relationship per (subject,reviewer). relationships: self|manager|peer|report. reviewer_user_id always stored (dedup/perm/notify); Phase 2 report must never expose it (anonymity, like survey).

**Why:** baseline for Phase 2 review. **How to apply:** These are verified-secure and do NOT re-flag:
- requirePermission("review:manage") on EVERY action (read+write). Pages double-gate via getMyPermissions incl "*".
- resolveActiveOrgUserIds(orgId, ids) filters org + isActive + [[convention-profile-status-active-filter]] activeProfileFilter via leftJoin — cross-tenant/archived stripped. Used by addReviewSubjects, setReviewers, getReviewOrgUsers, getReviewerSuggestions.
- Self-guard: setReviewers filters `id !== subjectUserId`; self assignment auto-created only in addReviewSubjects.
- Status machine server-enforced: draft=full edit; active=add subject/reviewer allowed, remove blocked (toRemove only if isDraft); closed=locked. Checked in addReviewSubjects/removeReviewSubject/setReviewers/startReviewCycle.
- Transactions: addReviewSubjects (subjects+self assignments), setReviewers (delete+insert). onConflictDoNothing on both UNIQUEs.
- Audit void on every mutation; notify void fire-and-forget (skips actor==user); startReviewCycle notifies distinct reviewers.
- getActiveReviewCompetencies intentionally session-only (Phase 2 reviewers lack review:manage) — org-scoped, low risk.
