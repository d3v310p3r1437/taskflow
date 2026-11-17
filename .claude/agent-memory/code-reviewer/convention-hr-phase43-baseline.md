---
name: convention-hr-phase43-baseline
description: Phase 4.3 HR/structure baseline (change-request Q-46, hunii_oron_tur primary, setPrimaryUnit, ORG-005 withOrg seed tx, AUD-001 empty baseline) and its open residuals
metadata:
  type: project
---

Phase 4.3 (commits c451666..7cadb30, reviewed 2026-11-17) verified solid — do NOT re-flag:
- Change requests: isOwnRequest (requester OR record owner) on approve+reject; cancel WHERE requestedBy+pending; payload stored Zod-parsed; field-level staleFields(oldPayload vs loadSnapshot) inside approve tx; targetMissing blocks approve.
- hunii_oron_tur is PRIMARY (PRIMARY_SUBTYPES + PRIMARY_SUBTYPES_SQL_LIST); COVER_SUBTYPES for labels; dry-run/phase4-hr.sql intentionally use the OLD list for case D.
- setPrimaryUnit(tx,...) keeps is_manager only when unit unchanged; endCurrentAppointment CAS on transfer/changePosition.
- createOrganization: one withOrg(newId) tx; seeds take tx; only roles has RLS (permissions/organizations/unit_types/holidays/badges none) so context is fine.
- static-guards MISSING_BASELINE now empty — any new required action without writeAuditLog fails CI.

Open residuals at review time:
- terminateEmployment UPDATE still not CAS (no isCurrent guard in tx) — use endCurrentAppointment.
- returnFromLeave ends a hunii_oron_tur substitute's only appointment but never archives the profile (still counted in headcount "total").
- approve ack is by field KEY not value → re-change between list render and approve is overwritten unseen.
- transferAppointment / upsertAppointment (re-hire reactivate) have no audit log (not in REQUIRED list).

**Why:** prevents re-reporting fixed items and keeps the gaps visible.
**How to apply:** when reviewing HR employment/change-request diffs, check only these residuals + new code. See [[convention-state-guard-cas]], [[convention-audit-log]].
