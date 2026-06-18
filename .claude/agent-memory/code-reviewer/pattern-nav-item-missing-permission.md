---
name: pattern-nav-item-missing-permission
description: new sidebar nav items sometimes omit the `permission` key, so the link shows for every user even when the page/action is permission-gated
metadata:
  type: project
---

Sidebar nav items declare an optional `permission` / `anyPermission` key that `usePermissions()` uses to filter visibility (see [[pattern-permission-not-unit-scoped]] for the provider). New modules sometimes add a nav item with NO permission key, so the link renders for everyone even though the underlying page guards with `requirePermission`. Non-managers click in and either see an empty list (server filters) or hit /forbidden.

**Why:** Meetings nav item (`/meetings`, "Хурлын үүрэг") was added with no permission key. The list page intentionally shows assigned meetings to non-managers, so a fully-hidden item is wrong too — but the project convention is every nav item declares a permission key.

**How to apply:** For new nav items, confirm a `permission`/`anyPermission` key exists. If the page is meant for all users (like a "my assignments" view) that is acceptable, but flag it so the author confirms the intent rather than it being an omission.
