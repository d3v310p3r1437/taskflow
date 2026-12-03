import type { DbClient } from "@/db/with-org";
import { publicHolidays } from "@/db/schema";
import { buildHolidayRows, STANDARD_HOLIDAY_YEARS } from "./mn-holiday-data";

export { STANDARD_HOLIDAY_YEARS };

/**
 * Байгууллагад стандарт Монголын баярын өдрүүдийг оруулна.
 * onConflictDoNothing тул давтаж дуудахад давхар оруулахгүй (идемпотент).
 *
 * RM-07 (D-52): `public_holidays` нь stage-3 RLS хүснэгт. `client` заавал — routed `db`-г анхдагчаар
 * авбал хүсэлтийн гадна (seed скрипт) org-гүй pool руу очиж RLS бичилтийг татгалздаг. Дуудагч нь
 * шинэ org-ийн `withOrg` tx эсвэл скриптийн owner client-ийг дамжуулна
 * (tests/unit/rls-outside-request.test.ts).
 */
export async function createDefaultHolidaysForOrg(
  orgId: string,
  client: Pick<DbClient, "insert">,
  years: number[] = [...STANDARD_HOLIDAY_YEARS],
): Promise<void> {
  const rows = buildHolidayRows(orgId, years);
  if (rows.length > 0) {
    await client.insert(publicHolidays).values(rows).onConflictDoNothing();
  }
}
