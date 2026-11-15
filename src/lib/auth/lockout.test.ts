import { describe, expect, it } from "vitest";
import { beforeSignInAttempt, isLocked, lockedMessage, LOCK_MINUTES, MAX_FAILED_SIGN_INS } from "./lockout";

const now = new Date("2026-11-15T02:00:00Z"); // UB 10:00

describe("D-26 · хэрэглэгч бүрийн нэвтрэлтийн түгжээ", () => {
  it("эхний 5 оролдлого нууц үгээ шалгуулна (тоологдоно)", () => {
    let failedCount = 0;
    for (let i = 1; i <= MAX_FAILED_SIGN_INS; i++) {
      const d = beforeSignInAttempt({ failedCount, lockedUntil: null }, now);
      expect(d).toEqual({ kind: "proceed", failedCount: i });
      if (d.kind === "proceed") failedCount = d.failedCount;
    }
  });
  it("6 дахь оролдлого 15 минут түгжинэ, тоолуур 0", () => {
    const d = beforeSignInAttempt({ failedCount: MAX_FAILED_SIGN_INS, lockedUntil: null }, now);
    expect(d.kind).toBe("lockedNow");
    if (d.kind !== "lockedNow") return;
    expect(d.failedCount).toBe(0);
    expect(d.lockedUntil.getTime() - now.getTime()).toBe(LOCK_MINUTES * 60_000);
  });
  it("түгжээтэй үед нууц үг шалгахгүй", () => {
    const until = new Date(now.getTime() + 60_000);
    expect(beforeSignInAttempt({ failedCount: 0, lockedUntil: until }, now)).toEqual({ kind: "locked", lockedUntil: until });
  });
  it("хугацаа дууссан түгжээний дараа тоолол шинээр эхэлнэ", () => {
    const expired = new Date(now.getTime() - 1);
    expect(beforeSignInAttempt({ failedCount: 0, lockedUntil: expired }, now)).toEqual({ kind: "proceed", failedCount: 1 });
    expect(isLocked(expired, now)).toBe(false);
  });
  it("мессеж UB цагаар", () => {
    expect(lockedMessage(new Date("2026-11-15T02:15:00Z"))).toContain("10:15 хүртэл");
  });
});
