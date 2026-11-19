import { describe, expect, it } from "vitest";
import { activeLeaveLabel } from "./active-leave";

describe("activeLeaveLabel (HR-008)", () => {
  it("type + expected end", () => {
    expect(activeLeaveLabel("childcare", "2027-05-01")).toEqual({
      short: "Хүүхэд асрах чөлөө · 2027-05-01 хүртэл",
      full: "Хүүхэд асрах чөлөө · 2027-05-01 хүртэл",
    });
  });
  it("open-ended leave shows only the type", () => {
    expect(activeLeaveLabel("maternity", null)).toEqual({ short: "Жирэмсний амралт", full: "Жирэмсний/амаржсаны амралт" });
  });
  it("no active leave → nothing", () => {
    expect(activeLeaveLabel(null, "2027-05-01")).toBeNull();
  });
});
