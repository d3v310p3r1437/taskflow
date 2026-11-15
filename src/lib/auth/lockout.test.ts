import { describe, expect, it } from "vitest";
import { afterFailedSignIn, isLocked, lockedMessage, LOCK_MINUTES, MAX_FAILED_SIGN_INS } from "./lockout";

const now = new Date("2026-11-15T02:00:00Z"); // UB 10:00

describe("D-26 · хэрэглэгч бүрийн нэвтрэлтийн түгжээ", () => {
  it("1–4 буруу оролдлого тоологдоно, түгжихгүй", () => {
    let c = 0;
    for (let i = 1; i < MAX_FAILED_SIGN_INS; i++) {
      const r = afterFailedSignIn(c, now);
      expect(r).toEqual({ failedCount: i, lockedUntil: null, lockedNow: false });
      c = r.failedCount;
    }
  });
  it("5 дахь буруу оролдлогоор 15 минут түгжиж, тоолуур 0 болно", () => {
    const r = afterFailedSignIn(MAX_FAILED_SIGN_INS - 1, now);
    expect(r.lockedNow).toBe(true);
    expect(r.failedCount).toBe(0);
    expect(r.lockedUntil!.getTime() - now.getTime()).toBe(LOCK_MINUTES * 60_000);
  });
  it("түгжээ хугацаа дуусмагц нээгдэнэ", () => {
    const until = new Date(now.getTime() + 60_000);
    expect(isLocked(until, now)).toBe(true);
    expect(isLocked(until, new Date(until.getTime() + 1))).toBe(false);
    expect(isLocked(null, now)).toBe(false);
  });
  it("мессеж UB цагаар", () => {
    expect(lockedMessage(new Date("2026-11-15T02:15:00Z"))).toContain("10:15 хүртэл");
  });
});
