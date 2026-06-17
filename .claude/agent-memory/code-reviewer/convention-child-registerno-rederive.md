---
name: convention-child-registerno-rederive
description: registrationNo is authoritative for birthDate/gender on children — re-derived server-side in both upsertChild AND approveChangeRequest
metadata:
  type: project
---

For `employee_children`, the `registrationNo` (Mongolian national register) is the
authoritative source for `birth_date` and `gender`. When present and valid, both
`upsertChild` (employee-extra.ts) and the `case "children"` in `approveChangeRequest`
(employee-change-requests.ts) re-parse it via `parseRegisterNo` + `toDateInputValue`
and overwrite the client-supplied birthDate/gender.

**Why:** Client preview computes parsed values, but they must not be trusted; server
re-derives so a tampered payload can't store mismatched dob/gender.

**How to apply:** Any new code path writing children must follow the same re-derive
pattern. Note the asymmetry: `approveChangeRequest` does NOT call `revalidatePath`
(unlike employee-extra which has a `revalidate()` helper) — see
[[convention-org-isolation-fk]] for related defense-in-depth patterns.
