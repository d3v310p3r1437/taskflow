import { describe, it, expect } from "vitest";
import {
  calcServiceDuration,
  monthsBetween,
  formatMonths,
  mergeAndSumMonths,
} from "./service-duration";

// ── Helpers ────────────────────────────────────────────────────

function hist(
  startDate: string,
  endDate: string | null,
  isInternal: boolean,
  positionCategory?: string,
  isCurrent = false,
) {
  return {
    startDate,
    endDate,
    isInternal,
    positionCategory: positionCategory ?? null,
    isCurrent,
  };
}

function apt(
  appointedDate: string,
  endDate: string | null,
  isCurrent = false,
  appointmentSubtype: string | null = null,
) {
  return { appointedDate, endDate, isCurrent, appointmentSubtype };
}

// ── monthsBetween ──────────────────────────────────────────────

describe("monthsBetween", () => {
  it("exact year boundaries", () => {
    expect(monthsBetween(new Date("2020-01-01"), new Date("2022-01-01"))).toBe(24);
  });

  it("partial year", () => {
    expect(monthsBetween(new Date("2020-01-01"), new Date("2020-07-01"))).toBe(6);
  });

  it("LEAVE-002: end day is inclusive (01-15 → next 01-14 = 12)", () => {
    expect(monthsBetween(new Date("2020-01-15"), new Date("2021-01-14"))).toBe(12);
    expect(monthsBetween(new Date("2020-01-15"), new Date("2021-01-13"))).toBe(11);
  });

  it("whole calendar month worked → 1, partial → 0", () => {
    expect(monthsBetween(new Date("2020-06-01"), new Date("2020-06-30"))).toBe(1);
    expect(monthsBetween(new Date("2020-06-01"), new Date("2020-06-29"))).toBe(0);
  });

  it("end before start → 0", () => {
    expect(monthsBetween(new Date("2022-01-01"), new Date("2020-01-01"))).toBe(0);
  });
});

// ── formatMonths ───────────────────────────────────────────────

describe("formatMonths", () => {
  it("0 → dash", () => {
    expect(formatMonths(0)).toBe("—");
  });

  it("negative → dash", () => {
    expect(formatMonths(-5)).toBe("—");
  });

  it("months only", () => {
    expect(formatMonths(11)).toBe("11 сар");
  });

  it("exact year, no months", () => {
    expect(formatMonths(12)).toBe("1 жил");
  });

  it("years + months", () => {
    expect(formatMonths(25)).toBe("2 жил 1 сар");
  });

  it("large value", () => {
    expect(formatMonths(60)).toBe("5 жил");
  });
});

// ── mergeAndSumMonths ──────────────────────────────────────────

describe("mergeAndSumMonths", () => {
  it("empty → 0", () => {
    expect(mergeAndSumMonths([])).toBe(0);
  });

  it("non-overlapping intervals → sum", () => {
    const result = mergeAndSumMonths([
      { start: new Date("2018-01-01"), end: new Date("2020-01-01") }, // 24
      { start: new Date("2021-01-01"), end: new Date("2023-01-01") }, // 24
    ]);
    expect(result).toBe(48);
  });

  it("overlapping intervals → merged, not doubled", () => {
    // A: 2020-01 → 2022-01 (24), B: 2021-01 → 2023-01 (24), merged: 2020-01 → 2023-01 = 36
    const result = mergeAndSumMonths([
      { start: new Date("2020-01-01"), end: new Date("2022-01-01") },
      { start: new Date("2021-01-01"), end: new Date("2023-01-01") },
    ]);
    expect(result).toBe(36);
  });
});

// ── calcServiceDuration ────────────────────────────────────────

describe("calcServiceDuration", () => {
  describe("empty input", () => {
    it("all zeros and dash labels", () => {
      const r = calcServiceDuration([], []);
      expect(r.totalServiceMonths).toBe(0);
      expect(r.orgServiceMonths).toBe(0);
      expect(r.publicServiceMonths).toBe(0);
      expect(r.otherServiceMonths).toBe(0);
      expect(r.totalServiceLabel).toBe("—");
      expect(r.orgServiceLabel).toBe("—");
    });
  });

  describe("isInternal categorization", () => {
    it("isInternal=true → orgService, not otherService", () => {
      // 2020-01-01 → 2022-01-01 = 24 months
      const r = calcServiceDuration([hist("2020-01-01", "2022-01-01", true)]);
      expect(r.orgServiceMonths).toBe(24);
      expect(r.otherServiceMonths).toBe(0);
      expect(r.publicServiceMonths).toBe(0);
      expect(r.totalServiceMonths).toBe(24);
    });

    it("isInternal=false + govt category (tz) → publicService", () => {
      const r = calcServiceDuration([hist("2020-01-01", "2023-01-01", false, "tz")]);
      expect(r.publicServiceMonths).toBe(36);
      expect(r.orgServiceMonths).toBe(0);
      expect(r.otherServiceMonths).toBe(0);
    });

    it("isInternal=false + govt category (tut) → publicService", () => {
      const r = calcServiceDuration([hist("2021-01-01", "2022-01-01", false, "tut")]);
      expect(r.publicServiceMonths).toBe(12);
      expect(r.orgServiceMonths).toBe(0);
    });

    it("isInternal=false + non-govt category (huviin) → otherService", () => {
      const r = calcServiceDuration([hist("2021-01-01", "2022-01-01", false, "huviin")]);
      expect(r.otherServiceMonths).toBe(12);
      expect(r.orgServiceMonths).toBe(0);
      expect(r.publicServiceMonths).toBe(0);
    });

    it("isInternal=false + no category → otherService", () => {
      const r = calcServiceDuration([hist("2021-01-01", "2022-07-01", false)]);
      expect(r.otherServiceMonths).toBe(18);
      expect(r.orgServiceMonths).toBe(0);
    });
  });

  describe("appointments", () => {
    it("closed appointment → orgService, not otherService", () => {
      const r = calcServiceDuration([], [apt("2020-01-01", "2023-01-01")]);
      expect(r.orgServiceMonths).toBe(36);
      expect(r.otherServiceMonths).toBe(0);
      expect(r.totalServiceMonths).toBe(36);
    });
  });

  describe("interval merging", () => {
    it("two overlapping isInternal intervals → merged, not doubled", () => {
      // A: 2020-01 → 2022-01 (24), B: 2021-01 → 2023-01 (24)
      // merged org: 2020-01 → 2023-01 = 36
      const r = calcServiceDuration([
        hist("2020-01-01", "2022-01-01", true),
        hist("2021-01-01", "2023-01-01", true),
      ]);
      expect(r.orgServiceMonths).toBe(36);
      expect(r.totalServiceMonths).toBe(36);
    });

    it("two adjacent isInternal intervals → contiguous merge", () => {
      // A: 2018-01 → 2020-01 (24), B: 2020-01 → 2022-01 (24)
      // adjacent: merged → 2018-01 → 2022-01 = 48
      const r = calcServiceDuration([
        hist("2018-01-01", "2020-01-01", true),
        hist("2020-01-01", "2022-01-01", true),
      ]);
      expect(r.orgServiceMonths).toBe(48);
    });

    it("two non-overlapping isInternal intervals → summed", () => {
      // A: 2018-01 → 2020-01 (24), B: 2021-01 → 2023-01 (24)
      const r = calcServiceDuration([
        hist("2018-01-01", "2020-01-01", true),
        hist("2021-01-01", "2023-01-01", true),
      ]);
      expect(r.orgServiceMonths).toBe(48);
    });

    it("isInternal history + overlapping appointment → merged for org", () => {
      // History: 2018-01 → 2021-01 (36), Apt: 2020-01 → 2023-01 (36)
      // overlap 2020-01 → 2021-01 (12)
      // merged org: 2018-01 → 2023-01 = 60
      const r = calcServiceDuration(
        [hist("2018-01-01", "2021-01-01", true)],
        [apt("2020-01-01", "2023-01-01")],
      );
      expect(r.orgServiceMonths).toBe(60);
    });

    it("isInternal history + non-overlapping appointment → summed for org", () => {
      // History: 2015-01 → 2017-01 (24), Apt: 2019-01 → 2022-01 (36)
      const r = calcServiceDuration(
        [hist("2015-01-01", "2017-01-01", true)],
        [apt("2019-01-01", "2022-01-01")],
      );
      expect(r.orgServiceMonths).toBe(60);
    });

    it("total deduplicates intervals across categories", () => {
      // isInternal: 2020-01 → 2022-01 (24), govt: 2021-01 → 2023-01 (24)
      // allIntervals merged: 2020-01 → 2023-01 = 36 (not 48)
      const r = calcServiceDuration([
        hist("2020-01-01", "2022-01-01", true),
        hist("2021-01-01", "2023-01-01", false, "tut"),
      ]);
      expect(r.totalServiceMonths).toBe(36);
      expect(r.orgServiceMonths).toBe(24);
      expect(r.publicServiceMonths).toBe(24);
    });
  });

  describe("mixed history split", () => {
    it("isInternal + govt + non-govt → each bucket correct", () => {
      const r = calcServiceDuration([
        hist("2015-01-01", "2017-01-01", true),            // org: 24
        hist("2017-01-01", "2019-01-01", false, "tz"),     // public: 24
        hist("2019-01-01", "2020-01-01", false, "huviin"), // other: 12
      ]);
      expect(r.orgServiceMonths).toBe(24);
      expect(r.publicServiceMonths).toBe(24);
      expect(r.otherServiceMonths).toBe(12);
      // contiguous → merged total = 60
      expect(r.totalServiceMonths).toBe(60);
    });

    it("all govt categories (tt, tu) count as public", () => {
      const r = calcServiceDuration([
        hist("2018-01-01", "2019-01-01", false, "tt"),
        hist("2019-01-01", "2020-01-01", false, "tu"),
      ]);
      expect(r.publicServiceMonths).toBe(24);
      expect(r.otherServiceMonths).toBe(0);
    });

    it("history + appointment combined total", () => {
      // External history (other): 2015-01 → 2018-01 (36)
      // Appointment (org): 2018-01 → 2021-01 (36)
      const r = calcServiceDuration(
        [hist("2015-01-01", "2018-01-01", false, "huviin")],
        [apt("2018-01-01", "2021-01-01")],
      );
      expect(r.otherServiceMonths).toBe(36);
      expect(r.orgServiceMonths).toBe(36);
      // contiguous → merged total = 72
      expect(r.totalServiceMonths).toBe(72);
    });
  });

  describe("isCurrent and edge cases", () => {
    it("isCurrent=true + null endDate → uses today as end", () => {
      const start = new Date();
      start.setFullYear(start.getFullYear() - 1);
      const startStr = start.toISOString().slice(0, 10);

      const r = calcServiceDuration([hist(startStr, null, true, undefined, true)]);
      // ~12 months; allow ±1 for day-of-month boundary
      expect(r.orgServiceMonths).toBeGreaterThanOrEqual(11);
      expect(r.orgServiceMonths).toBeLessThanOrEqual(13);
    });

    it("isCurrent=false + null endDate → interval skipped", () => {
      const r = calcServiceDuration([hist("2020-01-01", null, true, undefined, false)]);
      expect(r.orgServiceMonths).toBe(0);
      expect(r.totalServiceMonths).toBe(0);
    });

    it("null startDate → interval skipped", () => {
      const r = calcServiceDuration([
        { startDate: null, endDate: "2022-01-01", isInternal: true, positionCategory: null, isCurrent: false },
      ]);
      expect(r.orgServiceMonths).toBe(0);
    });

    it("end date before start date → interval skipped", () => {
      const r = calcServiceDuration([hist("2022-01-01", "2020-01-01", true)]);
      expect(r.orgServiceMonths).toBe(0);
    });

    it("end date same as start date → interval skipped (e <= s)", () => {
      const r = calcServiceDuration([hist("2020-06-01", "2020-06-01", true)]);
      expect(r.orgServiceMonths).toBe(0);
    });
  });

  describe("label format", () => {
    it("orgServiceLabel reflects orgServiceMonths", () => {
      const r = calcServiceDuration([hist("2020-01-01", "2022-01-01", true)]);
      expect(r.orgServiceLabel).toBe("2 жил");
    });

    it("all labels produce dash when zero", () => {
      const r = calcServiceDuration([], []);
      expect(r.publicServiceLabel).toBe("—");
      expect(r.otherServiceLabel).toBe("—");
    });
  });
});
