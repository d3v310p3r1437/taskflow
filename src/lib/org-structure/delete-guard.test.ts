import { describe, it, expect } from "vitest";
import { checkUnitDeletable, type UnitDeleteDependents } from "./delete-guard";

const none: UnitDeleteDependents = { children: 0, members: 0, briefings: 0, leaveRules: 0, announcementTargets: 0 };

describe("checkUnitDeletable (ORG-002: чимээгүй cascade-гүй устгал)", () => {
  it("холбоотой өгөгдөлгүй нэгжийг устгаж болно", () => {
    expect(checkUnitDeletable(none)).toBeNull();
  });
  it("дэд нэгжтэй бол хориглоно", () => {
    expect(checkUnitDeletable({ ...none, children: 1 })).toMatch(/дэд нэгж/);
  });
  it("томилогдсон ажилтантай бол хориглоно (user_org_units cascade-ээс хамгаална)", () => {
    expect(checkUnitDeletable({ ...none, members: 3 })).toMatch(/3 ажилтны томилгоо/);
  });
  it("ХАБЭА, амралтын дүрэм, зарлалын хүлээн авагчтай бол хориглож, бүгдийг нэрлэнэ", () => {
    const msg = checkUnitDeletable({ ...none, briefings: 1, leaveRules: 2, announcementTargets: 4 });
    expect(msg).toMatch(/ХАБЭА/);
    expect(msg).toMatch(/2 амралтын давхцлын дүрэм/);
    expect(msg).toMatch(/4 зарлалын хүлээн авагч/);
  });
});
