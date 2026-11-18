/**
 * Ажилласан хугацаа болон нөхцөлөөр ээлжийн амралтын эрх тооцно.
 * Хөдөлмөрийн тухай хууль — 99 дүгээр зүйл.
 */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Баяр эсэхийг тодорхойлно.
 * Зөвхөн org DB-ийн баярын өдрүүдийг (YYYY-MM-DD) ашиглана.
 * orgHolidays undefined буюу хоосон бол зөвхөн бямба/ням хасагдана.
 */
function isHoliday(cur: Date, orgHolidays?: ReadonlySet<string>): boolean {
  const iso = `${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`;
  return orgHolidays?.has(iso) ?? false;
}

/** Date → "YYYY-MM-DD" local time. toISOString() UTC хөрвүүлэлтийг зайлсхийнэ (timezone-safe). */
export function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** start-ээс n ажлын өдөр зарцуулахад хүрэх огноог буцаана (start = 1-р өдөр). */
export function addWorkDays(start: Date, n: number, orgHolidays?: ReadonlySet<string>): Date {
  if (n <= 0) return new Date(start);
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  let count = 0;
  while (true) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6 && !isHoliday(cur, orgHolidays)) {
      count++;
      if (count >= n) break;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return cur;
}

/** start-ээс end хүртэл (хоёуланг оролцуулан) ажлын өдрийг тооцно. */
export function countWorkDays(start: Date, end: Date, orgHolidays?: ReadonlySet<string>): number {
  let count = 0;
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);

  while (cur <= endDay) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6 && !isHoliday(cur, orgHolidays)) {
      count++;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

// ── Хуулийн хүснэгт: нэмэгдэл өдрүүд ───────────────────────────
// [minYears, maxYears (inclusive), normalDays, harmfulDays]
// ХТХ 99.5/99.6 by COMPLETED years of service (serviceYears = floor(months / 12)):
// "6 дахь жилийн эхнээс 10 дахь жилийг дуусталх" = the 6th year has begun = 5 years completed …
// "32 дахь жилээс" = 31 years completed. [minCompleted, maxCompleted, normal, abnormal]
const ADDITIONAL_DAYS: ReadonlyArray<[number, number, number, number]> = [
  [5,  9,  3,  5],
  [10, 14, 5,  7],
  [15, 19, 7,  9],
  [20, 24, 9,  12],
  [25, 30, 11, 15],
  [31, Infinity, 14, 18],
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

/**
 * Хөдөлмөрийн чадвар алдалтын бичлэг тухайн календарийн жилтэй давхцаж байгаа эсэх.
 * Идэвхтэй = start_date <= жилийн эцэс AND (end_date NULL эсвэл end_date >= жилийн эхлэл).
 *
 * TZ-safe: startDate/endDate нь PG `date` баганаас ирсэн zero-padded ISO ("YYYY-MM-DD")
 * мөрүүд тул лексикографоор шууд харьцуулна (getYearlyLeaveStats-ийн overlap хэвтэй ижил).
 * end_date === null → тодорхойгүй хугацаа → аль ч ирээдүйн жилд давхцана.
 */
export function disabilityOverlapsYear(
  startDate: string,
  endDate: string | null,
  year: number,
): boolean {
  const yearStart = `${year}-01-01`;
  const yearEnd   = `${year}-12-31`;
  return startDate <= yearEnd && (endDate === null || endDate >= yearStart);
}
