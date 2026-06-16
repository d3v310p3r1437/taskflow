/**
 * Монгол Улсын нийтийн баярын өгөгдөл — DB import-гүй, тусдаа модуль.
 * default-holidays.ts болон backfill script хоёул энэ файлаас ашиглана.
 */

export const MN_FIXED_HOLIDAYS: ReadonlyArray<{ mmdd: string; name: string }> = [
  { mmdd: "01-01", name: "Шинэ жил" },
  { mmdd: "03-08", name: "Олон улсын эмэгтэйчүүдийн өдөр" },
  { mmdd: "06-01", name: "Хүүхдийн баяр" },
  { mmdd: "07-11", name: "Наадам" },
  { mmdd: "07-12", name: "Наадам" },
  { mmdd: "07-13", name: "Наадам" },
  { mmdd: "07-14", name: "Наадам" },
  { mmdd: "07-15", name: "Наадам" },
  { mmdd: "11-26", name: "Бүгд найрамдах тунхагласан өдөр" },
  { mmdd: "12-29", name: "Тусгаар тогтнолоо сэргээсний өдөр" },
];

/**
 * Шилжих баярын огнооны жагсаалт (YYYY-MM-DD).
 * Эх сурвалж: officeholidays.com (2024-2027 баталгаажсан; 2028 тооцоолсон).
 *
 * 2025: Цагаан сар Монголын лунар хуанлиар 3-р сард (Хятадын лунар 1-р сар 29-нд биш).
 * 2028: qppstudio.net-ийн Цагаан сар 2-р сар 26; бусдыг лунар зайгаар тооцлоо.
 */
export const MN_FLOATING_HOLIDAYS: Readonly<Record<number, ReadonlyArray<{ date: string; name: string }>>> = {
  2024: [
    { date: "2024-02-09", name: "Цагаан сар" },
    { date: "2024-02-10", name: "Цагаан сар" },
    { date: "2024-02-11", name: "Цагаан сар" },
    { date: "2024-02-12", name: "Цагаан сар" },
    { date: "2024-05-23", name: "Их дэлхийн гэгээрэл" },
    { date: "2024-11-01", name: "Их эзэн Чингис хааны өдөр" },
  ],
  2025: [
    { date: "2025-02-28", name: "Цагаан сар" },
    { date: "2025-03-01", name: "Цагаан сар" },
    { date: "2025-03-02", name: "Цагаан сар" },
    { date: "2025-03-03", name: "Цагаан сар" },
    { date: "2025-06-11", name: "Их дэлхийн гэгээрэл" },
    { date: "2025-11-20", name: "Их эзэн Чингис хааны өдөр" },
  ],
  2026: [
    { date: "2026-02-16", name: "Цагаан сар" },
    { date: "2026-02-17", name: "Цагаан сар" },
    { date: "2026-02-18", name: "Цагаан сар" },
    { date: "2026-02-19", name: "Цагаан сар" },
    { date: "2026-05-31", name: "Их дэлхийн гэгээрэл" },
    { date: "2026-11-10", name: "Их эзэн Чингис хааны өдөр" },
  ],
  2027: [
    { date: "2027-02-06", name: "Цагаан сар" },
    { date: "2027-02-07", name: "Цагаан сар" },
    { date: "2027-02-08", name: "Цагаан сар" },
    { date: "2027-02-09", name: "Цагаан сар" },
    { date: "2027-05-20", name: "Их дэлхийн гэгээрэл" },
    { date: "2027-11-29", name: "Их эзэн Чингис хааны өдөр" },
  ],
  2028: [
    { date: "2028-02-25", name: "Цагаан сар" },
    { date: "2028-02-26", name: "Цагаан сар" },
    { date: "2028-02-27", name: "Цагаан сар" },
    { date: "2028-02-28", name: "Цагаан сар" },
    { date: "2028-06-08", name: "Их дэлхийн гэгээрэл" },
    { date: "2028-11-17", name: "Их эзэн Чингис хааны өдөр" },
  ],
};

export const STANDARD_HOLIDAY_YEARS = [2024, 2025, 2026, 2027, 2028] as const;
export type StandardHolidayYear = (typeof STANDARD_HOLIDAY_YEARS)[number];

export function buildHolidayRows(
  orgId: string,
  years: number[],
): Array<{ organizationId: string; holidayDate: string; name: string }> {
  const rows: Array<{ organizationId: string; holidayDate: string; name: string }> = [];
  for (const year of years) {
    for (const { mmdd, name } of MN_FIXED_HOLIDAYS) {
      rows.push({ organizationId: orgId, holidayDate: `${year}-${mmdd}`, name });
    }
    const floating = MN_FLOATING_HOLIDAYS[year];
    if (floating) {
      for (const { date, name } of floating) {
        rows.push({ organizationId: orgId, holidayDate: date, name });
      }
    }
  }
  return rows;
}
