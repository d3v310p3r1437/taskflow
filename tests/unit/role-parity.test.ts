// EVAL-007: org-admin gets the same permissions whether the org comes from the seed, the backfill
// script or the in-app "create organization" flow (src/lib/default-roles.ts). Phase 4's catalog
// replaces the three lists; until then they must not drift.
import fs from "node:fs";
import { expect, it } from "vitest";

function keysOf(file: string, start: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  const i = src.indexOf(start);
  if (i < 0) throw new Error(`${start} not found in ${file}`);
  const body = src.slice(i, src.indexOf("];", i));
  return [...body.matchAll(/"([a-z0-9:-]+)"/g)].map((m) => m[1]).sort();
}

it("org-admin permission lists match across seed, backfill and default roles", () => {
  const defaults = keysOf("src/lib/default-roles.ts", "const ORG_ADMIN_PERMISSION_KEYS = [");
  expect(keysOf("scripts/seed.ts", "const orgAdminKeys = [")).toEqual(defaults);
  expect(keysOf("scripts/backfill-permissions.ts", "const ORG_ADMIN_KEYS = [")).toEqual(defaults);
});
