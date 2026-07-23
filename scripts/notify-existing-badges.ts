/**
 * Нэг удаагийн script: OPT-IN нэвтрүүлэхээс ӨМНӨ цол авсан ажилтнуудад
 * "танд цол байна, идэвхжүүлж болно" гэсэн мэдэгдэл илгээнэ.
 *
 * ⚠️ ЯАГААД: badge_history.announced_at бүгд backfill-ээр тэмдэглэгдсэн тул
 * announceBadgeTiers эдгээр хуучин цолыг алгасна → эзэд нь цолоо мэдэхгүй,
 * opt-in-г хэзээ ч идэвхжүүлэхгүй. Энэ script тэр цоорхойг нөхнө.
 *
 * IDEMPOTENT: type="badge_tier" мэдэгдэл АЛЬ ХЭДИЙН байгаа ажилтныг алгасна —
 * дахин ажиллуулбал давхардуулахгүй.
 *
 * Usage:  npx tsx scripts/notify-existing-badges.ts
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq, count, inArray } from "drizzle-orm";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function main() {
  console.log("Хуучин цолтой ажилтнуудад мэдэгдэл илгээж байна...");

  // Цол бүхий ажилтан бүрийн цолны тоо (идэвхтэй цол, идэвхтэй ажилтан)
  const holders = await db
    .select({
      userId:         schema.employeeBadges.userId,
      organizationId: schema.employeeBadges.organizationId,
      cnt:            count(),
    })
    .from(schema.employeeBadges)
    .innerJoin(schema.users, eq(schema.users.id, schema.employeeBadges.userId))
    .innerJoin(
      schema.badgeDefinitions,
      eq(schema.badgeDefinitions.id, schema.employeeBadges.badgeDefinitionId),
    )
    .where(and(
      eq(schema.users.isActive, true),
      eq(schema.badgeDefinitions.isActive, true),
    ))
    .groupBy(schema.employeeBadges.userId, schema.employeeBadges.organizationId);

  if (holders.length === 0) {
    console.log("Цолтой ажилтан алга.");
    await client.end();
    return;
  }

  // Аль хэдийн badge_tier мэдэгдэл авсан ажилтнуудыг тодорхойлж алгасна (idempotent)
  const userIds = holders.map((h) => h.userId);
  const notified = await db
    .select({ userId: schema.notifications.userId })
    .from(schema.notifications)
    .where(and(
      eq(schema.notifications.type, "badge_tier"),
      inArray(schema.notifications.userId, userIds),
    ))
    .groupBy(schema.notifications.userId);
  const notifiedSet = new Set(notified.map((n) => n.userId));

  const pending = holders.filter((h) => !notifiedSet.has(h.userId));
  if (pending.length === 0) {
    console.log("Бүх цолтой ажилтан аль хэдийн мэдэгдэл авсан байна.");
    await client.end();
    return;
  }

  await db.insert(schema.notifications).values(
    pending.map((h) => ({
      organizationId: h.organizationId,
      userId:         h.userId,
      type:           "badge_tier",
      title:          "Танд цол байна",
      body:           `Танд ${h.cnt} цол байна. Профайлаасаа идэвхжүүлж бусдад харуулах боломжтой.`,
      link:           "/my-profile",
    })),
  );

  console.log(`✅ ${pending.length} ажилтанд мэдэгдэл илгээлээ (нийт цолтой: ${holders.length}).`);
  await client.end();
}

main().catch((err) => {
  console.error("Алдаа:", err);
  process.exit(1);
});
