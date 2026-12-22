import { describe, it, expect } from "vitest";
import { matchesPersonName } from "@/lib/utils/name-match";

const bat = { lastName: "Дорж", firstName: "Болдбаатар" };

describe("matchesPersonName", () => {
  it.each(["", "   ", "дорж", "ДОРЖ", "баатар", "дорж болд", "болд дорж", "Д.Болдбаатар", " Дорж   Болд "])("«%s» олдоно", (q) => {
    expect(matchesPersonName(q, bat)).toBe(true);
  });
  it.each(["Сүрэн", "дорж сүрэн", "доржб"])("«%s» олдохгүй", (q) => {
    expect(matchesPersonName(q, bat)).toBe(false);
  });
  it("нэр хоосон (null) байхад унахгүй", () => {
    expect(matchesPersonName("болд", { lastName: null, firstName: "Болд" })).toBe(true);
    expect(matchesPersonName("болд", { lastName: null, firstName: null })).toBe(false);
  });
});
