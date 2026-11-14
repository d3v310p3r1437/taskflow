// Layout-time background check. Deliberately NOT a "use server" module (SEC-001): the server
// layout passes the session user's own org; clients cannot invoke this.

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  users, feedPosts, notifications,
  badgeHistory, badgeDefinitions, badgeTiers, userBadgeSettings,
} from "@/db/schema";
import { computeBadgesForUsers } from "@/lib/badges/compute";
import { formatShortName } from "@/lib/utils/format-short-name";
import { revalidatePath } from "next/cache";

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

    // Шинэ tier-үүдийг feed-д зарлана (opt-out хүндэтгэнэ, давхардахгүй)
    await announceBadgeTiers(orgId);
  } catch {
    // Never surface errors to the layout
  }
}

/**
 * badge_history дахь announced_at IS NULL мөрүүдийг feed-д зарлана.
 *
 * ⚠️ АТОМИК ЭЗЭМШИЛ: эхлээд `UPDATE ... WHERE announced_at IS NULL ... RETURNING`
 * -ээр мөрүүдийг ЭЗЭМШИНЭ (announced болгоно), дараа нь ЗӨВХӨН эзэмшсэн мөрд feed
 * пост үүсгэнэ. Ингэснээр зэрэгцээ хүсэлт/дахин скан давхардал үүсгэхгүй
 * (feed_posts дедуп index eventDate=NULL үед ажилладаггүй тул код талын
 * баталгаа = ганц эзэмшил). FOR UPDATE SKIP LOCKED — зэрэгцээ мөр алгасна.
 * Opt-out/идэвхгүй мөр эзэмшигдэнэ ч постгүй (үер сэргийлэх — дахин скан хийхгүй).
 */
async function announceBadgeTiers(orgId: string): Promise<void> {
  // 1. Атомоор эзэмших (нэг удаагийн урсгалын аюулгүйн дээд хязгаар 200)
  const claimedRes = await db.execute(sql`
    UPDATE badge_history SET announced_at = now()
    WHERE id IN (
      SELECT id FROM badge_history
      WHERE organization_id = ${orgId} AND announced_at IS NULL
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const claimedIds = (claimedRes as unknown as { id: string }[]).map((r) => r.id);
  if (claimedIds.length === 0) return;

  // 2. Эзэмшсэн мөрүүдийн харагдах мэдээлэл (нэр/цол/tier/visibility)
  const info = await db
    .select({
      userId:            badgeHistory.userId,
      badgeDefinitionId: badgeHistory.badgeDefinitionId,
      tierLevel:         badgeHistory.tierLevel,
      lastName:          users.lastName,
      firstName:         users.firstName,
      userActive:        users.isActive,
      badgeName:         badgeDefinitions.name,
      badgeActive:       badgeDefinitions.isActive,
      tierName:          badgeTiers.name,
      badgesVisible:     userBadgeSettings.badgesVisible,
    })
    .from(badgeHistory)
    .innerJoin(users, eq(users.id, badgeHistory.userId))
    .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, badgeHistory.badgeDefinitionId))
    .innerJoin(
      badgeTiers,
      and(
        eq(badgeTiers.badgeDefinitionId, badgeHistory.badgeDefinitionId),
        eq(badgeTiers.tierLevel, badgeHistory.tierLevel),
      ),
    )
    .leftJoin(userBadgeSettings, eq(userBadgeSettings.userId, badgeHistory.userId))
    .where(inArray(badgeHistory.id, claimedIds));

  let posted = false;
  for (const p of info) {
    // Идэвхгүй ажилтан/цол — юу ч хийхгүй (аль хэдийн announced гэж эзэмшсэн)
    if (!p.userActive || !p.badgeActive) continue;

    // 🔴 Ажилтанд өөрт нь МЭДЭГДЭНЭ (visibility-аас ҮЛ хамааран — эс бол opt-in
    //    ажилтан цол авсанаа мэдэхгүй, хэзээ ч идэвхжүүлэхгүй). Дедуп нь announced_at
    //    атомик эзэмшил — history мөр бүрийг НЭГ л удаа боловсруулна. Систем мэдэгдэл
    //    тул actor байхгүй → notify() биш, шууд insert.
    await withOrg(orgId, (tx) => tx.insert(notifications).values({
      organizationId: orgId,
      userId:         p.userId,
      type:           "badge_tier",
      title:          "Шинэ цол",
      body:           `Та "${p.badgeName}" цолны "${p.tierName}" түвшинд хүрлээ. Профайлаасаа идэвхжүүлж бусдад харуулах боломжтой.`,
      link:           "/my-profile",
    }));

    // Feed зарлал — ЗӨВХОН ажилтан цолоо идэвхжүүлсэн (opt-in) үед
    if (p.badgesVisible !== true) continue;

    const name = formatShortName(p.lastName, p.firstName);
    await db
      .insert(feedPosts)
      .values({
        organizationId: orgId,
        authorId:       null,
        content:        `🏅 ${name} "${p.badgeName}" цолны "${p.tierName}" түвшинд хүрлээ! Баяр хүргэе 🎉`,
        type:              "auto",
        autoType:          "badge_tier",
        subjectUserId:     p.userId,
        eventDate:         null, // NULL → PG unique index-т мөргөлдөхгүй; дедуп нь announced_at эзэмшил
        badgeDefinitionId: p.badgeDefinitionId,
        badgeTierLevel:    p.tierLevel,
      })
      .onConflictDoNothing();
    posted = true;
  }

  if (posted) revalidatePath("/feed");
}
