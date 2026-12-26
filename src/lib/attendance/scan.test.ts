import { describe, expect, it } from "vitest";
import { attendanceQrPath, cameraErrorText } from "./scan";

const O = "7b0f3c0e-0000-4000-8000-000000000001", T = "AbCd_efGh-123456";

describe("in-app QR reader", () => {
  it("opens our own page whatever address the code has", () => {
    for (const host of ["http://192.168.0.154:3000", "https://taskflow.example", "https://evil.example"])
      expect(attendanceQrPath(`${host}/attendance/qr?o=${O}&t=${T}&next=//evil.example`)).toBe(`/attendance/qr?o=${O}&t=${T}`);
  });

  it("ignores every other code", () => {
    for (const text of ["", "hello", "https://example.com", `https://x.mn/other?o=${O}&t=${T}`, `https://x.mn/attendance/qr?o=1&t=${T}`,
      `https://x.mn/attendance/qr?o=${O}`, `https://x.mn/attendance/qr?o=${O}&t=short`, `https://x.mn/attendance/qr?o=${O}&t=AbCd/efGh+123456`, `javascript:alert(1)`])
      expect(attendanceQrPath(text), text).toBeNull();
  });

  it("says what to do when the camera does not open", () => {
    expect(cameraErrorText("NotAllowedError")).toContain("зөвшөөрөл");
    expect(cameraErrorText("NotFoundError")).toContain("олдсонгүй");
    expect(cameraErrorText("Whatever")).toContain("Дахин оролдоно уу");
  });
});
