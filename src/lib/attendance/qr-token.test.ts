import { describe, expect, it } from "vitest";
import { currentWindow, qrToken, verifyQrToken } from "./qr-token";

const NOW = new Date("2026-12-15T10:00:10+08:00");
const w = currentWindow(NOW);

describe("qr token", () => {
  it("is 16 chars", () => expect(qrToken("s", "org", w)).toHaveLength(16));
  it("current and previous window valid", () => {
    expect(verifyQrToken("s", "org", qrToken("s", "org", w), NOW)).toBe(true);
    expect(verifyQrToken("s", "org", qrToken("s", "org", w - 1), NOW)).toBe(true);
  });
  it("two windows old invalid", () => {
    expect(verifyQrToken("s", "org", qrToken("s", "org", w - 2), NOW)).toBe(false);
    expect(verifyQrToken("s", "org", qrToken("s", "org", w + 1), NOW)).toBe(false);
  });
  it("other org token invalid", () => {
    expect(verifyQrToken("s", "org", qrToken("s", "other", w), NOW)).toBe(false);
  });
  it("tampered token invalid", () => {
    const t = qrToken("s", "org", w);
    const bad = (t[0] === "A" ? "B" : "A") + t.slice(1);
    expect(verifyQrToken("s", "org", bad, NOW)).toBe(false);
    expect(verifyQrToken("s", "org", t.slice(0, 10), NOW)).toBe(false);
  });
});
