/**
 * D-26: per-user sign-in lockout. Pure rules (unit-tested); the DB writes live in the Better-Auth
 * before-hook (src/lib/auth/server.ts) and the admin unlock action (src/server/actions/users.ts).
 *
 * - Every sign-in attempt for an existing account is counted BEFORE the password is checked, in a
 *   row-locked transaction, so parallel requests cannot slip past the limit (4.2 review).
 * - At most 5 attempts between successes: the 6th attempt locks the account for 15 minutes (the
 *   attacker gets 5 password checks). A successful sign-in resets the counter.
 * - While locked the password is not checked at all; an expired lock starts a fresh count.
 * - Unknown e-mails are not tracked (no account to lock) — the IP rate limit covers them.
 */
import { ubDateTimeOf } from "@/lib/utils/tz";

export const MAX_FAILED_SIGN_INS = 5;
export const LOCK_MINUTES = 15;

export function isLocked(lockedUntil: Date | null | undefined, now: Date = new Date()): boolean {
  return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}

export type AttemptDecision =
  | { kind: "locked"; lockedUntil: Date }                       // still locked — refuse
  | { kind: "lockedNow"; lockedUntil: Date; failedCount: 0 }    // this attempt crosses the limit
  | { kind: "proceed"; failedCount: number };                   // counted; check the password

/** Decision for one more sign-in attempt, given the stored state. */
export function beforeSignInAttempt(
  state: { failedCount: number; lockedUntil: Date | null },
  now: Date = new Date(),
): AttemptDecision {
  if (isLocked(state.lockedUntil, now)) return { kind: "locked", lockedUntil: state.lockedUntil! };
  const base = state.lockedUntil ? 0 : state.failedCount; // an expired lock starts over
  const next = base + 1;
  if (next > MAX_FAILED_SIGN_INS) {
    return { kind: "lockedNow", lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000), failedCount: 0 };
  }
  return { kind: "proceed", failedCount: next };
}

/** Message shown on the sign-in form while locked (time in Ulaanbaatar). */
export function lockedMessage(lockedUntil: Date): string {
  return `Нууц үгийг олон удаа буруу оруулсан тул бүртгэл ${ubDateTimeOf(lockedUntil).slice(11, 16)} хүртэл түр түгжигдсэн. Дараа дахин оролдох эсвэл администратортай холбогдоно уу.`;
}
