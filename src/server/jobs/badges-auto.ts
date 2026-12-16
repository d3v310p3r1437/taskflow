// Layout-time background check. Deliberately NOT a "use server" module (SEC-001): the server
// layout passes the session user's own org; clients cannot invoke this.

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { asOrg } from "@/db/org-routing";
import {
  users, feedPosts,
  badgeHistory, badgeDefinitions, badgeTiers, userBadgeSettings,
} from "@/db/schema";
import { computeBadgesForUsers } from "@/lib/badges/compute";
import { formatShortName } from "@/lib/utils/format-short-name";
import { notifySystem } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { getOrgModulesSystem } from "@/lib/modules/state-system";

// ── In-memory daily guard (feed-auto-той ижил хэв маяг) ────────
// Per org, per process: өдөрт нэг л удаа бүх ажилтныг batch тооцно.
// Эхний зочин тухайн өдрийн тооцоог өдөөнө, дараагийнх алгасна.
// Cache сервер restart дээр цэвэрлэгдэнэ — upsert/onConflictDoNothing давталтад аюулгүй.
const orgDailyCache = new Map<string, string>(); // orgId → "YYYY-MM-DD" of the last SUCCESSFUL run
const inFlight = new Map<string, Promise<void>>();   // orgId → run in progress (one per org)
const lastFailure = new Map<string, number>();       // orgId → time of the last failed run
const RETRY_AFTER_MS = 15 * 60 * 1000;               // a failing run is retried at most every 15 min

/**
 * Called from the layout through after() (BADGE-003): runs once per org per day after the response,
 * never blocking a page. The day is marked done only after a successful run, so a failure is retried
 * by the next request (and logged) instead of being skipped until the process restarts.
 * RLS stage 3 (RM-07 batch 2): after() callbacks may run without the request's session, so the run
 * is scoped with asOrg(orgId) — badges/feed tables are org-isolated.
 */
export async function checkBadgesDaily(_userId: string, orgId: string): Promise<void> {
  if (!orgId) return;
  const running = inFlight.get(orgId);
  if (running) return running;
  const failedAt = lastFailure.get(orgId);
  if (failedAt && Date.now() - failedAt < RETRY_AFTER_MS) return;
  const run = asOrg(orgId, async () => {
    try {
      const pgResult = await db.execute(sql`SELECT CURRENT_DATE::text AS today`);
      const today: string = (pgResult[0] as { today: string }).today;
      if (orgDailyCache.get(orgId) === today) return;

      const rows = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));

      const enabledModules = await getOrgModulesSystem(orgId);
      await computeBadgesForUsers(orgId, rows.map((r) => r.id), enabledModules);

      // Шинэ tier-үүдийг feed-д зарлана (opt-out хүндэтгэнэ, давхардахгүй)
      // RM-23: feed унтраалттай бол зарлалын пост үүсгэхгүй (ажилтны мэдэгдэл хэвээр).
      await announceBadgeTiers(orgId, enabledModules.has("feed"));
      orgDailyCache.set(orgId, today);
      lastFailure.delete(orgId);
    } catch (err) {
      lastFailure.set(orgId, Date.now());
      console.error("[badges-auto] daily badge run failed — retrying in 15 minutes at the earliest", err);
    } finally {
      inFlight.delete(orgId);
    }
  });
  inFlight.set(orgId, run);
  return run;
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
async function announceBadgeTiers(orgId: string, feedEnabled: boolean): Promise<void> {
  // BADGE-003: claim + feed posts in ONE transaction — a failure rolls the claim back, so the
  // announcement is retried instead of being lost. Notifications go out after the commit.
  const toNotify: { userId: string; badgeName: string; tierName: string }[] = [];
  const posted = await db.transaction(async (tx) => {
  // 1. Атомоор эзэмших (нэг удаагийн урсгалын аюулгүйн дээд хязгаар 200)
  const claimedRes = await tx.execute(sql`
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
  if (claimedIds.length === 0) return false;

  // 2. Эзэмшсэн мөрүүдийн харагдах мэдээлэл (нэр/цол/tier/visibility)
  const info = await tx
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
    //    тул actor байхгүй → notifySystem (Q-60).
    toNotify.push({ userId: p.userId, badgeName: p.badgeName, tierName: p.tierName });

    // Feed зарлал — ЗӨВХОН ажилтан цолоо идэвхжүүлсэн (opt-in) үед, feed модуль асаалттай бол (RM-23)
    if (p.badgesVisible !== true || !feedEnabled) continue;

    const name = formatShortName(p.lastName, p.firstName);
    await tx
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
  return posted;
  });

  for (const n of toNotify) {
    void notifySystem({
      organizationId: orgId,
      userIds:        [n.userId],
      type:           "badge_tier",
      title:          "Шинэ цол",
      body:           `Та "${n.badgeName}" цолны "${n.tierName}" түвшинд хүрлээ. Профайлаасаа идэвхжүүлж бусдад харуулах боломжтой.`,
      link:           "/my-profile",
    });
  }
  if (posted) revalidatePath("/feed");
}
