/**
 * Backfill script: одоо байгаа бүх org-д Монголын стандарт баярын өдрүүдийг оруулна.
 * Байгаа огноог нэрийг ШИНЭЧИЛНЭ (onConflictDoUpdate) — хуучин нэртэй өгөгдлийг стандарт болгоно.
 * Давтаж ажиллуулж болно (хоёр дахь удаа ямар ч өөрчлөлт гарахгүй).
 *
 * Ажиллуулах:
 *   npx tsx --tsconfig tsconfig.json scripts/backfill-holidays.ts
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { buildHolidayRows, STANDARD_HOLIDAY_YEARS } from "../src/lib/mn-holiday-data";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function main() {
  const orgs = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.organizations);

  console.log(`${orgs.length} байгууллага олдлоо. Жилүүд: ${STANDARD_HOLIDAY_YEARS.join(", ")}`);

  let totalUpserted = 0;
  for (const org of orgs) {
    const rows = buildHolidayRows(org.id, [...STANDARD_HOLIDAY_YEARS]);
    const result = await db
      .insert(schema.publicHolidays)
      .values(rows)
      .onConflictDoUpdate({
        target: [schema.publicHolidays.organizationId, schema.publicHolidays.holidayDate],
        set:    { name: sql`excluded.name` },
      })
      .returning({ id: schema.publicHolidays.id });
    console.log(`  ✓ ${org.name}: ${result.length} баяр upsert хийлээ`);
    totalUpserted += result.length;
  }

  console.log(`\nДууслаа. Нийт ${totalUpserted} баяр шинэчлэгдлээ.`);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
