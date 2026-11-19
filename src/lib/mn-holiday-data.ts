/**
 * Монгол Улсын нийтийн баярын өгөгдөл — DB import-гүй, тусдаа модуль.
 * default-holidays.ts болон backfill script хоёул энэ файлаас ашиглана.
 */

/**
 * Хөдөлмөрийн тухай хууль (2021 шинэчилсэн найруулга) 97.1 — нийтээр амрах баярын өдрүүд,
 * тогтмол огноотой хэсэг (2023-07-07-ны нэмэлтээр Наадам 7/10-аас).
 * https://legalinfo.mn/mn/detail/16230709635751
 */
export const MN_FIXED_HOLIDAYS: ReadonlyArray<{ mmdd: string; name: string }> = [
  { mmdd: "01-01", name: "Шинэ жил" },
  { mmdd: "03-08", name: "Олон улсын эмэгтэйчүүдийн өдөр" },
  { mmdd: "06-01", name: "Хүүхдийн баяр" },
  { mmdd: "07-10", name: "Үндэсний их баяр наадам" },
  { mmdd: "07-11", name: "Үндэсний их баяр наадам" },
  { mmdd: "07-12", name: "Үндэсний их баяр наадам" },
  { mmdd: "07-13", name: "Үндэсний их баяр наадам" },
  { mmdd: "07-14", name: "Үндэсний их баяр наадам" },
  { mmdd: "07-15", name: "Үндэсний их баяр наадам" },
  { mmdd: "11-26", name: "Бүгд Найрамдах Улс тунхагласан өдөр" },
  { mmdd: "12-29", name: "Үндэсний эрх чөлөө, тусгаар тогтнолоо сэргээсний баярын өдөр" },
];

/**
 * 97.1-ийн билгийн тооллоор шилждэг баярууд — огноог ХН жил бүр бүртгэнэ (Q-57); албан ёсоор
 * баталгаажаагүй огноог кодод хадгалахгүй (өмнөх officeholidays.com-ын өгөгдөл 2026 онд 2 хоног
 * зөрж байсан). Ажлын өдөр шилжүүлэх Засгийн газрын шийдвэрийг (жишээ нь битүүн) ч ХН оруулна.
 */
export const MN_LUNAR_HOLIDAY_NAMES = [
  "Цагаан сар",                     // 97.1.2 хаврын тэргүүн сарын шинийн 1, 2, 3
  "Бурхан багшийн Их дүйчин өдөр",  // 97.1.4 зуны тэргүүн сарын шинийн 15
  "Их Эзэн Чингис хааны өдөр",      // 97.1.7 өвлийн тэргүүн сарын шинийн 1
] as const;

/** Wrong label in the old seed data → the law's name (97.1.4). */
export const RENAMED_HOLIDAYS: Readonly<Record<string, string>> = {
  "Их дэлхийн гэгээрэл": "Бурхан багшийн Их дүйчин өдөр",
};

/** Years the fixed holidays are seeded for on organization creation. */
export const STANDARD_HOLIDAY_YEARS = [2024, 2025, 2026, 2027, 2028, 2029, 2030] as const;
export type StandardHolidayYear = (typeof STANDARD_HOLIDAY_YEARS)[number];

/** Lunar holidays not yet recorded for `year` (case-insensitive name match). */
export function missingLunarHolidays(year: number, recordedNames: string[]): string[] {
  const have = recordedNames.map((n) => n.toLowerCase());
  return MN_LUNAR_HOLIDAY_NAMES.filter((n) => !have.some((h) => h.includes(n.toLowerCase())));
}

export function buildHolidayRows(
  orgId: string,
  years: number[],
): Array<{ organizationId: string; holidayDate: string; name: string }> {
  const rows: Array<{ organizationId: string; holidayDate: string; name: string }> = [];
  for (const year of years) {
    for (const { mmdd, name } of MN_FIXED_HOLIDAYS) {
      rows.push({ organizationId: orgId, holidayDate: `${year}-${mmdd}`, name });
    }
  }
  return rows;
}
