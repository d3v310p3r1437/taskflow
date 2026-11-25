import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";

// CODE-003 (8.3): server actions must not issue 2+ separate writes outside db.transaction()/withOrg().
// The scanner is heuristic (counts write calls in the body); the actions below were reviewed by
// hand — each branch performs a single write (update OR insert / delete OR insert).
const REVIEWED_SINGLE_WRITE_PER_BRANCH = new Set([
  "employee-extra.ts:upsertFamily",
  "employee-extra.ts:upsertMilitary",
  "employee-extra.ts:upsertAward",
  "employee-extra.ts:upsertDisabilityRecord",
  "employee-extra.ts:upsertLegalRecord",
  "employee-extra.ts:upsertWork",
  "employee-extra.ts:upsertChild",
  "file-repository.ts:transferRepositoryOwnership",
  "org-units.ts:toggleOrgUnitActive",
  "work-schedule.ts:assignShiftToPosition",
]);

describe("multi-step writes are transactional (CODE-003)", () => {
  it("no unreviewed action has 2+ writes outside a transaction", () => {
    const out = execFileSync(process.execPath, ["docs/improvement/tools/multi-write-scan.mjs", "--json"], { encoding: "utf8" });
    const rows = JSON.parse(out) as { file: string; action: string; kinds: string }[];
    const unexpected = rows
      .map((r) => `${r.file.split("/").pop()}:${r.action}`)
      .filter((k) => !REVIEWED_SINGLE_WRITE_PER_BRANCH.has(k));
    expect(unexpected, "wrap these in db.transaction() (or add to the reviewed list with a reason)").toEqual([]);
  });
});
