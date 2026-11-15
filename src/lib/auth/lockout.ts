/**
 * D-26: per-user sign-in lockout. Pure rules (unit-tested); the DB writes live in the Better-Auth
 * hooks (src/lib/auth/server.ts) and the admin unlock action (src/server/actions/users.ts).
 *
 * - 5 consecutive wrong passwords → locked for 15 minutes; the counter restarts after a lock.
 * - A successful sign-in clears the counter and any lock.
 * - Unknown e-mails are not tracked (no account to lock) — the IP rate limit covers them.
 */
import { ubDateTimeOf } from "@/lib/utils/tz";

export const MAX_FAILED_SIGN_INS = 5;
export const LOCK_MINUTES = 15;

export function isLocked(lockedUntil: Date | null | undefined, now: Date = new Date()): boolean {
  return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}

/** State after one more wrong password, given the stored counter. */
export function afterFailedSignIn(failedCount: number, now: Date = new Date()): {
  failedCount: number;
  lockedUntil: Date | null;
  lockedNow: boolean;
} {
  const next = failedCount + 1;
  if (next >= MAX_FAILED_SIGN_INS) {
    return { failedCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000), lockedNow: true };
  }
  return { failedCount: next, lockedUntil: null, lockedNow: false };
}

/** Message shown on the sign-in form while locked (time in Ulaanbaatar). */
export function lockedMessage(lockedUntil: Date): string {
  return `Нууц үгийг ${MAX_FAILED_SIGN_INS} удаа буруу оруулсан тул бүртгэл ${ubDateTimeOf(lockedUntil).slice(11, 16)} хүртэл түр түгжигдсэн. Дараа дахин оролдох эсвэл администратортай холбогдоно уу.`;
}
