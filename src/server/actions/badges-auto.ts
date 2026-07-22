"use server";

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { computeBadgesForUsers } from "@/lib/badges/compute";

// ── In-memory daily guard (feed-auto-той ижил хэв маяг) ────────
// Per org, per process: өдөрт нэг л удаа бүх ажилтныг batch тооцно.
// Эхний зочин тухайн өдрийн тооцоог өдөөнө, дараагийнх алгасна.
// Cache сервер restart дээр цэвэрлэгдэнэ — upsert/onConflictDoNothing давталтад аюулгүй.
const orgDailyCache = new Map<string, string>(); // orgId → "YYYY-MM-DD"

/** Layout-д дуудагдана. Алдааг хэзээ ч гадагш гаргахгүй. */
export async function checkBadgesDaily(_userId: string, orgId: string): Promise<void> {
  try {
    if (!orgId) return;
    const pgResult = await db.execute(sql`SELECT CURRENT_DATE::text AS today`);
    const today: string = (pgResult[0] as { today: string }).today;

    if (orgDailyCache.get(orgId) === today) return;
    orgDailyCache.set(orgId, today);

    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));

    await computeBadgesForUsers(orgId, rows.map((r) => r.id));
  } catch {
    // Never surface errors to the layout
  }
}
