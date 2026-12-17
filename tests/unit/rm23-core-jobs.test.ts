import fs from "node:fs";
import { describe, expect, it } from "vitest";

// RM-23 regression: checkLeaveReturns auto-ends core HR employee_leaves (not the annual-leave
// module), so the (app) layout must run it for every org, whatever modules are switched off.
describe("(app)/layout core HR jobs are not module-gated", () => {
  const src = fs.readFileSync("src/app/(app)/layout.tsx", "utf8");
  it("checkLeaveReturns / checkDepartures run without an on(...) module check", () => {
    for (const fn of ["checkLeaveReturns", "checkDepartures"]) {
      const line = src.split(/\r?\n/).find((l) => l.includes(`${fn}(session.user.id`));
      expect(line, fn).toBeDefined();
      expect(line, fn).not.toMatch(/\bon\(/);
    }
  });
});
