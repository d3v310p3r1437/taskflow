/**
 * Ажилласан хугацаа болон нөхцөлөөр ээлжийн амралтын эрх тооцно.
 * Хөдөлмөрийн тухай хууль — 99 дүгээр зүйл.
 */

// ── Монголын нийтээр амрах баярын тогтмол өдрүүд (MM-DD) ────────
const FIXED_HOLIDAYS: ReadonlySet<string> = new Set([
  "01-01", // Шинэ жил (1-р өдөр)
  "01-02", // Шинэ жил (2-р өдөр)
  "03-08", // Олон улсын эмэгтэйчүүдийн өдөр
  "06-01", // Хүүхдийн баяр
  "07-11", // Үндэсний их баяр наадам (1-р өдөр)
  "07-12", // Үндэсний их баяр наадам (2-р өдөр)
  "07-13", // Үндэсний их баяр наадам (3-р өдөр)
  "07-14", // Наадамд нэмэлт (заримдаа 4 дэх өдөр)
  "11-26", // Тусгаар тогтнолын өдөр
  "12-31", // Шинэ жилийн өмнөх өдөр
]);

/**
 * Цагаан сарын floating огнооны жагсаалт (YYYY-MM-DD).
 * Шар лунар хуанлиар тогтоогддог тул жил бүр гараар шинэчлэх шаардлагатай.
 */
const TSAGAAN_SAR_DATES: ReadonlySet<string> = new Set([
  // 2024
  "2024-02-10", "2024-02-11", "2024-02-12",
  // 2025
  "2025-01-29", "2025-01-30", "2025-01-31",
  // 2026
  "2026-02-17", "2026-02-18", "2026-02-19",
  // 2027
  "2027-02-07", "2027-02-08", "2027-02-09",
  // 2028
  "2028-01-27", "2028-01-28", "2028-01-29",
]);

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isHoliday(cur: Date, extraHolidays?: ReadonlySet<string>): boolean {
  const mmdd = `${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`;
  const iso  = `${cur.getFullYear()}-${mmdd}`;
  return (
    FIXED_HOLIDAYS.has(mmdd) ||
    TSAGAAN_SAR_DATES.has(iso) ||
    (extraHolidays !== undefined && extraHolidays.has(iso))
  );
}

/**
 * start-ээс n ажлын өдөр зарцуулахад хүрэх огноог буцаана (start = 1-р өдөр).
 * @param extraHolidays - Байгууллагын нэмэлт баярын өдрүүд (YYYY-MM-DD set, DB-ээс)
 */
export function addWorkDays(start: Date, n: number, extraHolidays?: ReadonlySet<string>): Date {
  if (n <= 0) return new Date(start);
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  let count = 0;
  while (true) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6 && !isHoliday(cur, extraHolidays)) {
      count++;
      if (count >= n) break;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return cur;
}

/**
 * start-ээс end хүртэл (хоёуланг оролцуулан) ажлын өдрийг тооцно.
 * @param extraHolidays - Байгууллагын нэмэлт баярын өдрүүд (YYYY-MM-DD set, DB-ээс)
 */
export function countWorkDays(start: Date, end: Date, extraHolidays?: ReadonlySet<string>): number {
  let count = 0;
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);

  while (cur <= endDay) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6 && !isHoliday(cur, extraHolidays)) {
      count++;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

// ── Хуулийн хүснэгт: нэмэгдэл өдрүүд ───────────────────────────
// [minYears, maxYears (inclusive), normalDays, harmfulDays]
const ADDITIONAL_DAYS: ReadonlyArray<[number, number, number, number]> = [
  [6,  10, 3,  5],
  [11, 15, 5,  7],
  [16, 20, 7,  9],
  [21, 25, 9,  12],
  [26, 31, 11, 15],
  [32, Infinity, 14, 18],
];

export type WorkCondition = "normal" | "harmful";

/**
 * Ажилласан жил болон нөхцөлөөр нийт ээлжийн амралтын эрх (ажлын өдрөөр) тооцно.
 */
export function calcLeaveEntitlement(
  serviceYears: number,
  condition: WorkCondition,
  isDisabledOrMinor: boolean,
  manualExtra: number,
): number {
  const base = isDisabledOrMinor ? 20 : 15;

  let additional = 0;
  for (const [min, max, normal, harmful] of ADDITIONAL_DAYS) {
    if (serviceYears >= min && serviceYears <= max) {
      additional = condition === "harmful" ? harmful : normal;
      break;
    }
  }

  return base + additional + (manualExtra ?? 0);
}
