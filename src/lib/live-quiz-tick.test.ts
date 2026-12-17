import { describe, it, expect, vi } from "vitest";

vi.mock("@/db", () => ({ db: {}, dbSystem: {} }));
vi.mock("@/db/org-routing", () => ({ asOrg: vi.fn() }));
vi.mock("./modules/state-system", () => ({ getOrgModulesSystem: vi.fn() }));

import { scheduledStartsForEnabledOrgs } from "./live-quiz-tick";
import { MODULE_KEYS, type ModuleKey } from "./modules/registry";

describe("RM-23: scheduled live quiz auto-start × quiz module", () => {
  it("quiz унтраалттай байгууллагын session-ийг алгасна; байгууллага бүрт нэг л уншина", async () => {
    const all: ReadonlySet<ModuleKey> = new Set(MODULE_KEYS);
    const noQuiz: ReadonlySet<ModuleKey> = new Set(MODULE_KEYS.filter((k) => k !== "quiz"));
    const read = vi.fn(async (orgId: string) => (orgId === "off" ? noQuiz : all));
    const rows = [
      { id: "s1", organizationId: "on" },
      { id: "s2", organizationId: "off" },
      { id: "s3", organizationId: "on" },
    ];
    const out = await scheduledStartsForEnabledOrgs(rows, read);
    expect(out.map((r) => r.id)).toEqual(["s1", "s3"]);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
