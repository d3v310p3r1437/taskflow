import { describe, it, expect } from "vitest";
import { formatDate, formatDateTime } from "./format";

// ── formatDate ───────────────────────────────────────────────────────────────

describe("formatDate", () => {
  it("PostgreSQL date string → анхны 10 тэмдэгт", () => {
    expect(formatDate("2026-06-15")).toBe("2026-06-15");
  });

  it("ISO timestamp string → зөвхөн огноогийн хэсэг", () => {
    expect(formatDate("2026-06-15T00:00:00.000Z")).toBe("2026-06-15");
  });

  it("Date object → local yyyy-MM-dd", () => {
    const d = new Date(2026, 5, 15); // June 15, 2026 local
    expect(formatDate(d)).toBe("2026-06-15");
  });

  it("UTC shift байхгүй: local Date буцаана", () => {
    const d = new Date(2026, 0, 1); // Jan 1, 2026 local
    expect(formatDate(d)).toBe("2026-01-01");
  });

  it("сар/өдөр zero-pad", () => {
    const d = new Date(2026, 0, 5); // Jan 5
    expect(formatDate(d)).toBe("2026-01-05");
  });
});

// ── formatDateTime ───────────────────────────────────────────────────────────

describe("formatDateTime", () => {
  it("null → хоосон string", () => {
    expect(formatDateTime(null)).toBe("");
  });

  it("undefined → хоосон string", () => {
    expect(formatDateTime(undefined)).toBe("");
  });

  it("Date object → yyyy-MM-dd HH:mm:ss", () => {
    const d = new Date("2026-06-15T10:30:45+08:00"); // shown in UB time (Q-50), any runtime TZ
    expect(formatDateTime(d)).toBe("2026-06-15 10:30:45");
  });

  it("цаг/минут/секунд zero-pad", () => {
    const d = new Date("2026-01-05T09:05:03+08:00");
    expect(formatDateTime(d)).toBe("2026-01-05 09:05:03");
  });

  it("шөнө дунд (00:00:00)", () => {
    const d = new Date("2026-06-15T00:00:00+08:00");
    expect(formatDateTime(d)).toBe("2026-06-15 00:00:00");
  });
});
