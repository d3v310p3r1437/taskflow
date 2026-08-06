---
name: pattern-no-session-revocation
description: Session revocation now partial — reset/self-change delete sessions; toggleUserActive deactivate still does NOT + layout ignores isActive
metadata:
  type: project
---

Session-revocation state as of 2026-08-06 (updated — earlier "no path revokes sessions" is now STALE):

- `changeMyPassword` (self-service, change-password.ts): deletes all sessions EXCEPT current — `ne(sessions.token, session.session.token)`. Correct: keeps user logged in on current device.
- `resetUserPassword` (admin, users.ts): deletes ALL `sessions` where userId=target inside the tx. Correct: admin reset logs target out everywhere.
- `forceChangePassword` (forced-change flow): still NO revocation (intended — user completing their own forced change).

**Residual gap (still open, 🟡):** `toggleUserActive` deactivation still does NOT delete sessions, AND `src/app/(app)/layout.tsx` only gates on `mustChangePassword` — it does NOT check `users.isActive`. So a deactivated user with a live Better-Auth session keeps full access until session expiry.

**Why:** Deactivation is a security/offboarding action; it must terminate active sessions. Now that reset revokes sessions, the deactivate path is an inconsistency.

**How to apply:** When reviewing `toggleUserActive` (or any lock/offboard action), flag missing `delete(sessions).where(eq(sessions.userId, target))` as 🟡, and note layout lacks isActive gate. Password actions are now covered — do NOT re-flag them. Related: [[convention-audit-log]].
