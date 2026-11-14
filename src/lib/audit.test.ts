import { describe, it, expect, vi, beforeEach } from "vitest";

const insertValues = vi.fn();
const insert = vi.fn(() => ({ values: insertValues }));

// RLS: writeAuditLog writes through withOrg(organizationId, tx => …).
const withOrgSpy = vi.fn();
vi.mock("@/db/with-org", () => ({
  withOrg: (orgId: string, fn: (tx: unknown) => Promise<unknown>) => {
    withOrgSpy(orgId);
    return fn({ insert: (...a: unknown[]) => (insert as (...x: unknown[]) => unknown)(...a) });
  },
}));

import { writeAuditLog } from "./audit";

const ORG = "org-1";

beforeEach(() => {
  insert.mockClear();
  insertValues.mockReset();
  insertValues.mockResolvedValue(undefined);
});

describe("writeAuditLog", () => {
  it("Q-61: хамгийн бага оролтоор бичиж, үлдсэн талбарыг null, result='success' болгоно", async () => {
    await writeAuditLog({ organizationId: ORG, action: "task.created" });
    expect(withOrgSpy).toHaveBeenCalledWith(ORG);
    expect(insertValues).toHaveBeenCalledTimes(1);
    expect(insertValues).toHaveBeenCalledWith({
      organizationId: ORG,
      actorUserId: null,
      actorName: null,
      action: "task.created",
      targetType: null,
      targetId: null,
      targetLabel: null,
      summary: null,
      metadata: null,
      result: "success",
      ipAddress: null,
    });
  });

  it("Q-61: бүх талбарыг дамжуулна (failure үр дүн орно)", async () => {
    await writeAuditLog({
      organizationId: ORG,
      actorUserId: "u1",
      actorName: "Бат",
      action: "permission.granted",
      targetType: "user",
      targetId: "u2",
      targetLabel: "Дорж",
      summary: "Эрх олгов",
      metadata: { roleId: "r1" },
      result: "failure",
    });
    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "u1",
        targetType: "user",
        targetId: "u2",
        metadata: { roleId: "r1" },
        result: "failure",
      }),
    );
  });

  it("AUD-002: DB алдааг залгина (одоогийн ажиллагаа — хэрэглэгчид алдаа харуулахгүй)", async () => {
    insertValues.mockRejectedValue(new Error("db down"));
    await expect(writeAuditLog({ organizationId: ORG, action: "x" })).resolves.toBeUndefined();
  });


});
