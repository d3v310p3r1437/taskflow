import { describe, expect, it } from "vitest";
import { effectiveBasis, retirementDate, retirementStatus, MIN_RETIREMENT_AGE } from "./retirement";
import { normalizePensionBasis, PENSION_BASIS } from "./pension-basis";

describe("RM-05 concessional retirement (2023 law, 5.1)", () => {
  it("general is unchanged without a basis", () => {
    expect(retirementDate("female", "1970-03-10")).toBe("2027-03-10");
    expect(retirementDate("female", "1970-03-10", { basis: "general" })).toBe("2027-03-10");
  });

  it("5.1.2: male 60 / female 55 (not the birth-year age)", () => {
    expect(retirementDate("male", "1980-05-01", { basis: "5.1.2" })).toBe("2040-05-01");
    expect(retirementDate("female", "1985-05-01", { basis: "5.1.2" })).toBe("2040-05-01");
  });

  it("5.1.3: women 50; a man falls back to general", () => {
    expect(retirementDate("female", "1980-01-15", { basis: "5.1.3" })).toBe("2030-01-15");
    expect(effectiveBasis("male", { basis: "5.1.3" })).toBe("general");
    expect(retirementDate("male", "1980-01-15", { basis: "5.1.3" })).toBe("2045-01-15");
  });

  it("5.1.4: male 50 / female 45", () => {
    expect(retirementDate("male", "1980-02-29", { basis: "5.1.4" })).toBe("2030-02-28");
    expect(retirementDate("female", "1985-07-01", { basis: "5.1.4" })).toBe("2030-07-01");
  });

  it("5.1.5 / 5.1.6: male 55 / female 50", () => {
    for (const basis of ["5.1.5", "5.1.6"]) {
      expect(retirementDate("male", "1980-01-01", { basis })).toBe("2035-01-01");
      expect(retirementDate("female", "1980-01-01", { basis })).toBe("2030-01-01");
    }
  });

  it("5.1.7 uses the HR date; without one it is general", () => {
    expect(retirementDate("male", "1980-01-01", { basis: "5.1.7", eligibleDate: "2031-06-30" })).toBe("2031-06-30");
    expect(effectiveBasis("male", { basis: "5.1.7", eligibleDate: null })).toBe("general");
    expect(retirementDate("male", "1980-01-01", { basis: "5.1.7" })).toBe("2045-01-01");
  });

  it("a concession is never later than the general rule", () => {
    // Woman born 1960: general 55 (2015); 5.1.2 also 55 → same.
    expect(retirementDate("female", "1960-04-04", { basis: "5.1.2" })).toBe("2015-04-04");
    // 5.1.7 date after the general date → general date wins.
    expect(retirementDate("female", "1960-04-04", { basis: "5.1.7", eligibleDate: "2030-01-01" })).toBe("2015-04-04");
  });

  it("status carries the basis used", () => {
    expect(retirementStatus("female", "1981-06-01", "2026-12-11", { basis: "5.1.4" }))
      .toEqual({ status: "reached", date: "2026-06-01", basis: "5.1.4" });
    expect(retirementStatus("male", "1977-03-01", "2026-12-11", { basis: "5.1.4" }))
      .toEqual({ status: "approaching", date: "2027-03-01", basis: "5.1.4" });
  });

  it("unknown basis / other gender fall back safely", () => {
    expect(normalizePensionBasis("x")).toBe("general");
    expect(normalizePensionBasis(null)).toBe("general");
    expect(PENSION_BASIS).toHaveLength(7);
    expect(retirementDate("other", "1980-01-01", { basis: "5.1.4" })).toBeNull();
  });

  it("SQL pre-filter floor covers the lowest fixed age", () => {
    expect(MIN_RETIREMENT_AGE).toEqual({ male: 50, female: 45 });
  });
});

describe("RM-05 review fixes", () => {
  it("5.1.7 with a date needs no birth date", () => {
    expect(retirementDate("male", null, { basis: "5.1.7", eligibleDate: "2031-06-30" })).toBe("2031-06-30");
    expect(retirementDate("male", null, { basis: "5.1.4" })).toBeNull();
    expect(retirementStatus(null, null, "2026-12-11", { basis: "5.1.7", eligibleDate: "2027-01-01" }))
      .toEqual({ status: "approaching", date: "2027-01-01", basis: "5.1.7" });
  });

  it("basis reports general when the general date wins", () => {
    expect(retirementStatus("female", "1960-04-04", "2026-12-11", { basis: "5.1.7", eligibleDate: "2030-01-01" }))
      .toEqual({ status: "reached", date: "2015-04-04", basis: "general" });
  });
});
