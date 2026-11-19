import { describe, it, expect } from "vitest";
import { isPositionChange } from "./auto-rules";

describe("FEED-005 дэвшлийн авто пост", () => {
  const cur = { positionId: "p2", appointedDate: "2026-11-18" };
  it("анхны томилгоо (өмнөхгүй) дэвшил биш", () => {
    expect(isPositionChange(cur, null)).toBe(false);
  });
  it("албан тушаал өөрчлөгдсөн, өмнөх нь хаагдсан → дэвшил", () => {
    expect(isPositionChange(cur, { positionId: "p1", endDate: "2026-11-17" })).toBe(true);
  });
  it("ижил албан тушаал (нэгж шилжилт) эсвэл хаагдаагүй өмнөх (хавсран) → үгүй", () => {
    expect(isPositionChange(cur, { positionId: "p2", endDate: "2026-11-17" })).toBe(false);
    expect(isPositionChange(cur, { positionId: "p1", endDate: null })).toBe(false);
  });
  it("удаан завсартай дахин ажилд орох → үгүй", () => {
    expect(isPositionChange(cur, { positionId: "p1", endDate: "2020-01-31" })).toBe(false);
  });
});
