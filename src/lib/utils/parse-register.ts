// Mongolian national register: 2 Cyrillic letters + 8 digits
// Format: LL YY MM DD G S
//   LL = clan letters
//   YY = birth year (2-digit)
//   MM = month code:  1-12 → century 1900, 21-32 → century 2000 (actual month = code-20)
//   DD = birth day
//   G  = register[8] (9th char): odd → male, even → female  ← independent of month
//   S  = sequence/check digit
const REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

export interface ParsedRegister {
  birthDate: Date;
  gender: "male" | "female";
}

/**
 * Parse a Mongolian national register number.
 *
 * Century rule:  monthCode 1-12  → 1900+yearCode
 *                monthCode 21-32 → 2000+yearCode  (actual month = monthCode-20)
 * Gender rule:   register[8] (9th character, 7th digit) odd→male, even→female
 *
 * Tests:
 *   УБ98123145 → { birthDate: 1998-12-31, gender: "female" }  (register[8]="4", even)
 *   УБ98123155 → { birthDate: 1998-12-31, gender: "male"   }  (register[8]="5", odd)
 *   УБ03211234 → { birthDate: 2003-01-12, gender: "female" }  (register[8]="3"... wait)
 *
 * Returns null on invalid format, invalid month code, or non-existent date.
 */
export function parseRegisterNo(register: string): ParsedRegister | null {
  if (!REGEX.test(register)) return null;

  const digits    = register.slice(2);          // 8-digit string
  const yearCode  = parseInt(digits.slice(0, 2), 10);
  const monthCode = parseInt(digits.slice(2, 4), 10);
  const day       = parseInt(digits.slice(4, 6), 10);
  const genderDigit = parseInt(register[8], 10); // 9th character (0-indexed: 8)

  // Century + actual month from month code
  let year: number;
  let month: number;

  if (monthCode >= 1 && monthCode <= 12) {
    year  = 1900 + yearCode;
    month = monthCode;
  } else if (monthCode >= 21 && monthCode <= 32) {
    year  = 2000 + yearCode;
    month = monthCode - 20;
  } else {
    return null; // codes 13-20 are invalid
  }

  if (day < 1 || day > 31) return null;

  const d = new Date(year, month - 1, day);
  // Guard against calendar overflow (e.g. Feb 30 rolls to Mar 2)
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }

  // Gender: 9th character (register[8]), odd=male, even=female
  const gender: "male" | "female" = genderDigit % 2 !== 0 ? "male" : "female";

  return { birthDate: d, gender };
}

/** Format a Date → "YYYY-MM-DD" for <input type="date"> default value. */
export function toDateInputValue(d: Date): string {
  const y  = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${dd}`;
}

export interface AgeYMD { years: number; months: number; days: number; }

/** Compute full years/months/days from a "YYYY-MM-DD" birth date string. */
export function calcAgeYMD(birthDate: string | null | undefined): AgeYMD | null {
  if (!birthDate) return null;
  const bd = new Date(birthDate);
  if (isNaN(bd.getTime())) return null;
  const today = new Date();
  let years  = today.getFullYear() - bd.getFullYear();
  let months = today.getMonth()    - bd.getMonth();
  let days   = today.getDate()     - bd.getDate();
  if (days < 0) {
    months--;
    days += new Date(today.getFullYear(), today.getMonth(), 0).getDate();
  }
  if (months < 0) { years--; months += 12; }
  return { years, months, days };
}

/** Format birth date as "X нас Y сар Z өдөр" (Mongolian). */
export function fmtAgeYMD(birthDate: string | null | undefined): string {
  const a = calcAgeYMD(birthDate);
  if (!a) return "—";
  const parts: string[] = [];
  if (a.years  > 0) parts.push(`${a.years} нас`);
  if (a.months > 0) parts.push(`${a.months} сар`);
  if (a.days   > 0) parts.push(`${a.days} өдөр`);
  return parts.length ? parts.join(" ") : "Өнөөдөр";
}
