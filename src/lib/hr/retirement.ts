// Q-56: retirement age by birth year — НДТХ (Нийгмийн даатгалын тухай хууль) 5-р зүйлийн тайлбар.
//   Male:   60 for birth year ≤ 1957; from 1958 +3 months per birth year; 65 from 1977.
//   Female: 55 for birth year ≤ 1962; from 1963 +3 months per birth year; 65 from 2002.
// Concessional (хөнгөлөлттэй) ages are a later step. Reaching the age is not grounds for
// dismissal (ХТХ 145.2) — the dashboard only informs.

export const RETIREMENT_WARN_YEARS = 2;

/** Retirement age in whole months, or null when gender is not male/female. */
export function retirementAgeMonths(gender: string | null | undefined, birthYear: number): number | null {
  if (gender === "male")   return 60 * 12 + Math.min(Math.max(birthYear - 1957, 0), 20) * 3;
  if (gender === "female") return 55 * 12 + Math.min(Math.max(birthYear - 1962, 0), 40) * 3;
  return null;
}

/** Lowest retirement age (years) a gender can have — coarse SQL pre-filter. */
export const MIN_RETIREMENT_AGE = { male: 60, female: 55 } as const;

/** "YYYY-MM-DD" + n months (day clamped to the month's end). */
function addMonths(date: string, months: number): string {
  const y = parseInt(date.slice(0, 4), 10);
  const m = parseInt(date.slice(5, 7), 10) - 1 + months;
  const d = parseInt(date.slice(8, 10), 10);
  const ty = y + Math.floor(m / 12);
  const tm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The date the person reaches retirement age, or null. */
export function retirementDate(gender: string | null | undefined, birthDate: string): string | null {
  const months = retirementAgeMonths(gender, parseInt(birthDate.slice(0, 4), 10));
  return months === null ? null : addMonths(birthDate, months);
}

/**
 * Q-56 list status on `today` ("YYYY-MM-DD", UB): "reached" (хэтэрсэн/хүрсэн),
 * "approaching" (within RETIREMENT_WARN_YEARS), otherwise null.
 */
export function retirementStatus(
  gender: string | null | undefined,
  birthDate: string,
  today: string,
): { status: "reached" | "approaching"; date: string } | null {
  const date = retirementDate(gender, birthDate);
  if (!date) return null;
  if (date <= today) return { status: "reached", date };
  if (addMonths(today, RETIREMENT_WARN_YEARS * 12) >= date) return { status: "approaching", date };
  return null;
}

/** "YYYY-MM-DD" yearsAgo years before `today` ("YYYY-MM-DD"). */
export function yearsBefore(today: string, yearsAgo: number): string {
  return addMonths(today, -yearsAgo * 12);
}

/** Age in whole years on `today` ("YYYY-MM-DD"). */
export function calcAge(birthDate: string, today: string): number {
  const by = parseInt(birthDate.slice(0, 4), 10);
  let age = parseInt(today.slice(0, 4), 10) - by;
  if (today.slice(5, 10) < birthDate.slice(5, 10)) age--;
  return age;
}
