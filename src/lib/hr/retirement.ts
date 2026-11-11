// Тэтгэврийн нас: эм=60, эр=65. Анхааруулга босго: 2 жилийн өмнө → 58/63.
export const RETIREMENT_AGE_FEMALE = 60;
export const RETIREMENT_AGE_MALE = 65;
export const RETIREMENT_WARN_YEARS = 2;

/** now-оос yearsAgo жилийн өмнөх "YYYY-MM-DD" (local). */
export function threshDate(now: Date, yearsAgo: number): string {
  const y = now.getFullYear() - yearsAgo;
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Төрсөн огноо ("YYYY-MM-DD") → нас. */
export function calcAge(birthDate: string, now: Date): number {
  const birthYear = parseInt(birthDate.substring(0, 4));
  const birthMonth = parseInt(birthDate.substring(5, 7));
  const birthDay = parseInt(birthDate.substring(8, 10));
  let age = now.getFullYear() - birthYear;
  if (now.getMonth() + 1 < birthMonth || (now.getMonth() + 1 === birthMonth && now.getDate() < birthDay)) {
    age--;
  }
  return age;
}

