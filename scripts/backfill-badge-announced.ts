/**
 * Backfill: mark all EXISTING badge_history rows as already announced.
 *
 * ⚠️ ЗОРИЛГО: Үе 1-д олгогдсон цолнууд (tenure г.м.) feed-д НЭГ ДОР зарлагдаж
 * урсгал үерлэхээс сэргийлнэ. db:push-ийн ДАРАА НЭГ УДАА ажиллуулна.
 *
 * Idempotent — зөвхөн announced_at IS NULL мөрүүдийг л шинэчилнэ. Дахин
 * ажиллуулбал хор хөнөөлгүй (шинээр олгогдсон цол announced_at IS NULL хэвээр
 * үлдэнэ гэвэл дараагийн ажиллуулалтад тэдгээр нь ч announced болно —
 * тиймээс энэ script-ийг зөвхөн Үе 2 нэвтрүүлэх үед НЭГ УДАА ажиллуул).
 *
 * Usage:  npx tsx scripts/backfill-badge-announced.ts
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { isNull, sql } from "drizzle-orm";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function main() {
  console.log("badge_history мөрүүдийг 'зарласан' гэж тэмдэглэж байна...");

  const result = await db
    .update(schema.badgeHistory)
    .set({ announcedAt: sql`${schema.badgeHistory.awardedAt}` })
    .where(isNull(schema.badgeHistory.announcedAt))
    .returning({ id: schema.badgeHistory.id });

  console.log(`✅ ${result.length} мөр тэмдэглэгдлээ (announced_at = awarded_at).`);
  console.log("   Цаашид олгогдох ШИНЭ tier л feed-д зарлагдана.");
  await client.end();
}

main().catch((err) => {
  console.error("Алдаа:", err);
  process.exit(1);
});
