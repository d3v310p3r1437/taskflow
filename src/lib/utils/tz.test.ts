import { describe, expect, it } from "vitest";
import {
  isPastDue,
  ubDateOf,
  ubDateTimeOf,
  ubEndOfDay,
  ubStartOfDay,
  ubToday,
  ubYear,
} from "./tz";

describe("UB day boundaries (Q-50)", () => {
  it("UTC 2026-01-31 20:00 is already 2026-02-01 in UB", () => {
    const t = new Date("2026-01-31T20:00:00Z");
    expect(ubDateOf(t)).toBe("2026-02-01");
    expect(ubToday(t)).toBe("2026-02-01");
  });

  it("UTC 15:59:59 is still the same UB day", () => {
    expect(ubDateOf(new Date("2026-03-10T15:59:59Z"))).toBe("2026-03-10");
    expect(ubDateOf(new Date("2026-03-10T16:00:00Z"))).toBe("2026-03-11");
  });

  it("year rolls over at UB midnight", () => {
    expect(ubYear(new Date("2026-12-31T16:30:00Z"))).toBe(2027);
    expect(ubYear(new Date("2026-12-31T15:30:00Z"))).toBe(2026);
  });

  it("formats date-time in UB", () => {
    expect(ubDateTimeOf(new Date("2026-05-01T00:00:00Z"))).toBe("2026-05-01 08:00:00");
    expect(ubDateTimeOf(new Date("2026-05-01T16:05:09Z"))).toBe("2026-05-02 00:05:09");
  });

  it("start/end of a UB day", () => {
    expect(ubStartOfDay("2026-11-04").toISOString()).toBe("2026-11-03T16:00:00.000Z");
    expect(ubEndOfDay("2026-11-04").toISOString()).toBe("2026-11-04T15:59:59.999Z");
  });

  it("rejects malformed dates", () => {
    expect(() => ubEndOfDay("2026-13-01")).toThrow(RangeError);
    expect(() => ubEndOfDay("2026-1-01")).toThrow(RangeError);
    expect(() => ubStartOfDay("")).toThrow(RangeError);
  });
});

describe("Q-51 overdue = from the next UB day", () => {
  const due = "2026-11-04";
  it("not overdue during the due day (UB 23:59)", () => {
    expect(isPastDue(due, new Date("2026-11-04T15:59:00Z"))).toBe(false);
  });
  it("not overdue at UB 08:00 of the due day (old UTC bug)", () => {
    expect(isPastDue(due, new Date("2026-11-04T00:00:00Z"))).toBe(false);
  });
  it("overdue from UB 00:00 the next day", () => {
    expect(isPastDue(due, new Date("2026-11-04T16:00:00Z"))).toBe(true);
  });
  it("accepts an instant deadline", () => {
    expect(isPastDue(ubEndOfDay(due), new Date("2026-11-04T16:00:00Z"))).toBe(true);
    expect(isPastDue(ubEndOfDay(due), new Date("2026-11-04T15:00:00Z"))).toBe(false);
  });
});

describe("parseUbDay", () => {
  it("parses filter bounds in UB", async () => {
    const { parseUbDay } = await import("./tz");
    expect(parseUbDay("2026-11-04")?.toISOString()).toBe("2026-11-03T16:00:00.000Z");
    expect(parseUbDay("2026-11-04", true)?.toISOString()).toBe("2026-11-04T15:59:59.999Z");
    expect(parseUbDay("bad")).toBeUndefined();
    expect(parseUbDay(undefined)).toBeUndefined();
  });
});

describe("isValidDateStr", () => {
  it("rejects calendar dates that Date would roll over", async () => {
    const { isValidDateStr, ubEndOfDay } = await import("./tz");
    expect(isValidDateStr("2026-02-28")).toBe(true);
    expect(isValidDateStr("2028-02-29")).toBe(true);
    expect(isValidDateStr("2026-02-29")).toBe(false);
    expect(isValidDateStr("2026-02-31")).toBe(false);
    expect(() => ubEndOfDay("2026-02-31")).toThrow(RangeError);
  });
});
