/** Мөчлөгийн огноо тооцоо ба label — client + server хоёуланд ашиглагдана. */

export type PeriodType = "month" | "quarter" | "half_year" | "year" | "custom";

const pad = (n: number) => String(n).padStart(2, "0");

/** Тухайн жил/сарын сүүлийн өдрийг буцаана (JS Date-ийн month-0-based зан ашиглан). */
function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Мөчлөгийн эхлэх/дуусах огноог тооцно.
 * @param periodType  Мөчлөгийн төрөл
 * @param year        Жил (month/quarter/half_year/year)
 * @param subPeriod   Сар (1–12), улирал (1–4), хагас жил (1–2) — custom-д шаардлагагүй
 * @param customStart custom periodType-д гар оруулсан эхлэх огноо "yyyy-MM-dd"
 * @param customEnd   custom periodType-д гар оруулсан дуусах огноо "yyyy-MM-dd"
 */
export function computePeriodDates(
  periodType: PeriodType,
  year: number,
  subPeriod?: number,
  customStart?: string,
  customEnd?: string,
): { periodStart: string; periodEnd: string } {
  if (periodType === "custom") {
    return { periodStart: customStart!, periodEnd: customEnd! };
  }
  if (periodType === "year") {
    return { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` };
  }
  if (periodType === "half_year") {
    const h = subPeriod ?? 1;
    return h === 1
      ? { periodStart: `${year}-01-01`, periodEnd: `${year}-06-30` }
      : { periodStart: `${year}-07-01`, periodEnd: `${year}-12-31` };
  }
  if (periodType === "quarter") {
    const q = subPeriod ?? 1;
    const startMonth = (q - 1) * 3 + 1;
    const endMonth   = q * 3;
    return {
      periodStart: `${year}-${pad(startMonth)}-01`,
      periodEnd:   `${year}-${pad(endMonth)}-${lastDayOfMonth(year, endMonth)}`,
    };
  }
  // month
  const m = subPeriod ?? 1;
  return {
    periodStart: `${year}-${pad(m)}-01`,
    periodEnd:   `${year}-${pad(m)}-${lastDayOfMonth(year, m)}`,
  };
}

/**
 * Q-07 / EVAL-005: төрөл ба огноо нийцэх эсэх (сервер шалгалт). custom-д зөвхөн эхлэх ≤ дуусах;
 * бусад нь тухайн төрлийн стандарт хил (сар/улирал/хагас жил/жил)-тэй яг таарах ёстой.
 */
export function isConsistentPeriod(periodType: string, periodStart: string, periodEnd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) return false;
  if (periodStart > periodEnd) return false;
  if (periodType === "custom") return true;
  const year = Number(periodStart.slice(0, 4));
  const month = Number(periodStart.slice(5, 7));
  const sub =
    periodType === "month" ? month
    : periodType === "quarter" ? Math.ceil(month / 3)
    : periodType === "half_year" ? (month <= 6 ? 1 : 2)
    : periodType === "year" ? undefined
    : null;
  if (sub === null) return false;
  const expected = computePeriodDates(periodType as PeriodType, year, sub);
  return expected.periodStart === periodStart && expected.periodEnd === periodEnd;
}

/**
 * Мөчлөгийн хэрэглэгчид харагдах label буцаана.
 * Жишээ: "2026 оны 7-р сар", "2026 оны 2-р улирал", "2026-01-01 — 2026-06-30"
 */
export function getPeriodLabel(
  periodType: PeriodType | string,
  periodStart: string,
  periodEnd: string,
): string {
  if (periodType === "custom") return `${periodStart} — ${periodEnd}`;
  const year = periodStart.slice(0, 4);
  if (periodType === "year") return `${year} он`;
  if (periodType === "half_year") {
    const month = parseInt(periodStart.slice(5, 7), 10);
    return month <= 6
      ? `${year} оны эхний хагас жил`
      : `${year} оны хоёр дахь хагас жил`;
  }
  if (periodType === "quarter") {
    const month = parseInt(periodStart.slice(5, 7), 10);
    const q = Math.ceil(month / 3);
    return `${year} оны ${q}-р улирал`;
  }
  if (periodType === "month") {
    const month = parseInt(periodStart.slice(5, 7), 10);
    return `${year} оны ${month}-р сар`;
  }
  return `${periodStart} — ${periodEnd}`;
}
