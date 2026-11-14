// EVAL-007 → phase 4.1: org-admin gets the same permissions whether the org comes from the seed,
// the backfill script or the in-app "create organization" flow, because all three read the
// catalog (src/lib/rbac/catalog.ts). Guard: no hand-maintained permission lists come back.
import fs from "node:fs";
import { expect, it } from "vitest";

const FILES = ["scripts/seed.ts", "scripts/backfill-permissions.ts", "scripts/lib/rbac-sync.ts", "src/lib/default-roles.ts"];

it("seed, backfill and default roles take keys from the catalog (no literal key lists)", () => {
  for (const f of FILES) {
    const src = fs.readFileSync(f, "utf8");
    expect(src, f).toMatch(/rbac\/catalog/);
    // a literal array of 3+ permission keys = a copy that can drift (rbac-sync holds the one-off
    // Q-21 transition list, which is not a role definition)
    if (f !== "scripts/lib/rbac-sync.ts") expect(src, f).not.toMatch(/\[\s*(?:"[a-z-]+:[a-z:-]+",?\s*){3,}/);
  }
});
