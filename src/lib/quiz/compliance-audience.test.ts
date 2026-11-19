import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { isComplianceMember, personalDueAt, type ComplianceQuizRow, type UserAudienceFacts } from "./compliance-audience";

const base: ComplianceQuizRow = {
  id: "q1", title: "T", audienceType: "units", audienceSelection: { unitIds: ["u1"], positionIds: [], userIds: [] },
  complianceDueAt: new Date("2026-12-01T00:00:00+08:00"), complianceGraceDays: 14,
};
const facts = (p: Partial<UserAudienceFacts> = {}): UserAudienceFacts => ({
  unitIds: new Set(), positionIds: new Set(), targetedQuizIds: new Set(), joinedAt: new Date("2026-01-01T00:00:00+08:00"), ...p,
});

describe("QUIZ-008 dynamic compliance audience (Q-32)", () => {
  it("шинэ ажилтан сонгосон нэгжид томилогдвол автоматаар хамрагдана", () => {
    expect(isComplianceMember("x", base, facts({ unitIds: new Set(["u1"]) }))).toBe(true);
    expect(isComplianceMember("x", base, facts({ unitIds: new Set(["u2"]) }))).toBe(false);
  });
  it("«Бүгд» — хэн ч; албан тушаал, нэрээр сонголт", () => {
    expect(isComplianceMember("x", { ...base, audienceType: "all", audienceSelection: null }, facts())).toBe(true);
    expect(isComplianceMember("x", { ...base, audienceType: "positions", audienceSelection: { unitIds: [], positionIds: ["p"], userIds: [] } }, facts({ positionIds: new Set(["p"]) }))).toBe(true);
    expect(isComplianceMember("x", { ...base, audienceType: "users", audienceSelection: { unitIds: [], positionIds: [], userIds: ["x"] } }, facts())).toBe(true);
  });
  it("4.7-оос өмнөх тест (сонголтгүй) snapshot-оор; оноосон хүн үргэлж гишүүн", () => {
    const legacy = { ...base, audienceSelection: null };
    expect(isComplianceMember("x", legacy, facts({ unitIds: new Set(["u1"]) }))).toBe(false);
    expect(isComplianceMember("x", legacy, facts({ targetedQuizIds: new Set(["q1"]) }))).toBe(true);
  });
  it("хугацаа = max(тестийн хугацаа, ажилд орсон + N хоног)", () => {
    expect(personalDueAt(base, new Date("2026-01-01T00:00:00+08:00"))).toEqual(base.complianceDueAt);
    expect(personalDueAt(base, new Date("2026-11-25T00:00:00+08:00"))).toEqual(new Date("2026-12-09T00:00:00+08:00"));
    expect(personalDueAt({ ...base, complianceGraceDays: null }, new Date("2026-11-30T00:00:00+08:00")))
      .toEqual(new Date("2026-12-14T00:00:00+08:00")); // анхдагч 14
    expect(personalDueAt({ ...base, complianceDueAt: null }, new Date())).toBeNull();
  });
});

import { employmentRunStart } from "./compliance-audience";

describe("QUIZ-008 ажилд орсон өдөр (давхар шалгалтын засвар)", () => {
  it("шилжүүлэлт/дэвшүүлэлт тасралтгүй тул анхны томилгооны өдөр хэвээр", () => {
    expect(employmentRunStart([
      { appointedDate: "2016-03-01", endDate: "2026-11-17", isCurrent: false },
      { appointedDate: "2026-11-18", endDate: null, isCurrent: true },
    ])).toBe("2016-03-01");
  });
  it("дахин ажилд орсон (завсартай) бол шинэ эхлэл", () => {
    expect(employmentRunStart([
      { appointedDate: "2016-03-01", endDate: "2020-01-31", isCurrent: false },
      { appointedDate: "2026-11-01", endDate: null, isCurrent: true },
    ])).toBe("2026-11-01");
  });
  it("одоогийн томилгоогүй бол null", () => {
    expect(employmentRunStart([{ appointedDate: "2016-03-01", endDate: "2020-01-31", isCurrent: false }])).toBeNull();
  });
});
