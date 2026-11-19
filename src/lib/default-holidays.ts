import { db } from "@/db";
import { publicHolidays } from "@/db/schema";
import { buildHolidayRows, STANDARD_HOLIDAY_YEARS } from "./mn-holiday-data";

export { STANDARD_HOLIDAY_YEARS };

/**
 * Байгууллагад стандарт Монголын баярын өдрүүдийг оруулна.
 * onConflictDoNothing тул давтаж дуудахад давхар оруулахгүй (идемпотент).
 */
export async function createDefaultHolidaysForOrg(
  orgId: string,
  years: number[] = [...STANDARD_HOLIDAY_YEARS],
  client: Pick<typeof db, "insert"> = db,
): Promise<void> {
  const rows = buildHolidayRows(orgId, years);
  if (rows.length > 0) {
    await client.insert(publicHolidays).values(rows).onConflictDoNothing();
  }
}
