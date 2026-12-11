// Q-56: retirement age by birth year — «Нийгмийн даатгалын сангаас олгох тэтгэврийн тухай» хууль (2023) 5.1.1-ийн тайлбар.
//   Male:   60 for birth year ≤ 1957; from 1958 +3 months per birth year; 65 from 1977.
//   Female: 55 for birth year ≤ 1962; from 1963 +3 months per birth year; 65 from 2002.
// RM-05: concessional bases 5.1.2–5.1.7 (pension-basis.ts) — fixed ages, or an HR-entered
// date for 5.1.7. Reaching the age is not grounds for dismissal (ХТХ 145.2) — the dashboard
// only informs.

import { CONCESSION_AGE, normalizePensionBasis, type PensionBasis } from "./pension-basis";

export type RetirementBasisInput = { basis?: string | null; eligibleDate?: string | null };

export const RETIREMENT_WARN_YEARS = 2;

/** Retirement age in whole months, or null when gender is not male/female. */
export function retirementAgeMonths(gender: string | null | undefined, birthYear: number): number | null {
  if (gender === "male")   return 60 * 12 + Math.min(Math.max(birthYear - 1957, 0), 20) * 3;
  if (gender === "female") return 55 * 12 + Math.min(Math.max(birthYear - 1962, 0), 40) * 3;
  return null;
}

/** Lowest retirement age (years) a gender can have — coarse SQL pre-filter (5.1.4).
 *  5.1.7 has no age: callers must also include rows with that basis. */
export const MIN_RETIREMENT_AGE = { male: 50, female: 45 } as const;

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

/** The 5.1.1 date (age by birth year), or null. */
function generalRetirementDate(gender: string | null | undefined, birthDate: string): string | null {
  const months = retirementAgeMonths(gender, parseInt(birthDate.slice(0, 4), 10));
  return months === null ? null : addMonths(birthDate, months);
}

/**
 * The basis that actually applies: the HR-chosen one when it gives this gender a date,
 * otherwise "general" (5.1.3 for a man, 5.1.7 without a date).
 */
export function effectiveBasis(gender: string | null | undefined, opts?: RetirementBasisInput): PensionBasis {
  const basis = normalizePensionBasis(opts?.basis);
  if (basis === "general") return "general";
  if (basis === "5.1.7") return opts?.eligibleDate ? "5.1.7" : "general";
  if (gender !== "male" && gender !== "female") return "general";
  return CONCESSION_AGE[basis][gender] === null ? "general" : basis;
}

/**
 * The date the person can retire and the basis that date comes from, or null.
 * 5.1.7 needs no birth date (HR enters the date); every other basis does.
 */
export function retirementResult(
  gender: string | null | undefined,
  birthDate: string | null | undefined,
  opts?: RetirementBasisInput,
): { date: string; basis: PensionBasis } | null {
  const general = birthDate ? generalRetirementDate(gender, birthDate) : null;
  const basis = effectiveBasis(gender, opts);
  if (basis === "general") return general ? { date: general, basis } : null;
  let concession: string;
  if (basis === "5.1.7") {
    concession = opts!.eligibleDate!.slice(0, 10);
  } else {
    if (!birthDate) return null;
    concession = addMonths(birthDate, CONCESSION_AGE[basis][gender as "male" | "female"]! * 12);
  }
  // A concession never makes it later than the general rule.
  return general && general < concession ? { date: general, basis: "general" } : { date: concession, basis };
}

/** The date the person can retire (on the given basis), or null. */
export function retirementDate(
  gender: string | null | undefined,
  birthDate: string | null | undefined,
  opts?: RetirementBasisInput,
): string | null {
  return retirementResult(gender, birthDate, opts)?.date ?? null;
}

/**
 * Q-56 list status on `today` ("YYYY-MM-DD", UB): "reached" (хэтэрсэн/хүрсэн),
 * "approaching" (within RETIREMENT_WARN_YEARS), otherwise null.
 */
export function retirementStatus(
  gender: string | null | undefined,
  birthDate: string | null | undefined,
  today: string,
  opts?: RetirementBasisInput,
): { status: "reached" | "approaching"; date: string; basis: PensionBasis } | null {
  const res = retirementResult(gender, birthDate, opts);
  if (!res) return null;
  const { date, basis } = res;
  if (date <= today) return { status: "reached", date, basis };
  if (addMonths(today, RETIREMENT_WARN_YEARS * 12) >= date) return { status: "approaching", date, basis };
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
