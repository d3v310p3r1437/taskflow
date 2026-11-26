// Layout-time background check. Deliberately NOT a "use server" module (SEC-001): the server
// layout passes the session user's own org; clients cannot invoke this.

import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  feedPosts,
  employeeProfiles,
  employmentHistory,
  employeeAppointments,
  users,
} from "@/db/schema";
import { formatShortName } from "@/lib/utils/format-short-name";
import { revalidatePath } from "next/cache";
import { isPositionChange } from "@/lib/feed/auto-rules";

// 4.0-аас хойшлуулсан засвар: eventDate-ийг UTC биш UB өдрөөр (DB холболт TimeZone=Asia/Ulaanbaatar).
// Хуучин UTC огноотой мөртэй давхардахгүйн тулд ижил (autoType, subject)-ийн сүүлийн 8 хоногийн постыг
// шалгаж байж оруулна (dedup түлхүүр өөрчлөгдсөн тул unique index дангаараа хангалтгүй).
async function recentAutoPostExists(orgId: string, autoType: string, subjectUserId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: feedPosts.id })
    .from(feedPosts)
    .where(and(
      eq(feedPosts.organizationId, orgId),
      eq(feedPosts.autoType, autoType),
      eq(feedPosts.subjectUserId, subjectUserId),
      gte(feedPosts.eventDate, sql`(CURRENT_DATE - 8)`),
    ))
    .limit(1);
  return !!row;
}

// ── In-memory daily guard ─────────────────────────────────────
// Per org, per process: prevents re-scanning all employees on every page load.
// First visitor of the day triggers the check; subsequent visitors skip it.
// Cache resets on server restart — onConflictDoNothing handles any re-runs.
const orgDailyCache = new Map<string, string>(); // orgId → "YYYY-MM-DD"

// ── checkAutoFeedPosts ────────────────────────────────────────

export async function checkAutoFeedPosts(
  _userId: string,
  orgId:   string,
): Promise<void> {
  try {
    // Get today's date from PostgreSQL so detection, eventDate, and cache key
    // all use the same timezone — prevents duplicate auto-posts near midnight.
    const pgResult = await db.execute(sql`SELECT CURRENT_DATE::text AS today`);
    const today: string = (pgResult[0] as { today: string }).today;

    if (orgDailyCache.get(orgId) === today) return;
    orgDailyCache.set(orgId, today);

    // ── 1. Birthdays ──────────────────────────────────────────
    const birthdayUsers = await withOrg(orgId, (tx) => tx
      .select({
        userId:    employeeProfiles.userId,
        lastName:  users.lastName,
        firstName: users.firstName,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          eq(employeeProfiles.organizationId, orgId),
          eq(users.isActive, true),
          eq(employeeProfiles.hideBirthday, false),
          sql`${employeeProfiles.birthDate} IS NOT NULL`,
          sql`EXTRACT(MONTH FROM ${employeeProfiles.birthDate}::date) = EXTRACT(MONTH FROM CURRENT_DATE)`,
          sql`EXTRACT(DAY   FROM ${employeeProfiles.birthDate}::date) = EXTRACT(DAY   FROM CURRENT_DATE)`,
        )
      ));

    for (const u of birthdayUsers) {
      const name = formatShortName(u.lastName, u.firstName);
      await db
        .insert(feedPosts)
        .values({
          organizationId: orgId,
          authorId:       null,
          content:        `🎂 ${name}-ийн төрсөн өдрийг тэмдэглэж байна! Баяр хүргэе 🎉`,
          type:           "auto",
          autoType:       "birthday",
          subjectUserId:  u.userId,
          eventDate:      today,
        })
        .onConflictDoNothing();
    }

    // ── 2. Work anniversaries (≥1 year, based on earliest internal start_date) ──
    const anniversaryRows = await withOrg(orgId, (tx) => tx
      .select({
        userId:    employeeProfiles.userId,
        lastName:  users.lastName,
        firstName: users.firstName,
        years: sql<number>`DATE_PART('year', AGE(CURRENT_DATE, MIN(${employmentHistory.startDate})::date))::int`.as("years"),
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .innerJoin(
        employmentHistory,
        and(
          eq(employmentHistory.employeeId, employeeProfiles.id),
          eq(employmentHistory.isInternal, true),
        )
      )
      .where(
        and(
          eq(employeeProfiles.organizationId, orgId),
          eq(users.isActive, true),
        )
      )
      .groupBy(employeeProfiles.userId, users.lastName, users.firstName)
      .having(
        and(
          sql`EXTRACT(MONTH FROM MIN(${employmentHistory.startDate})::date) = EXTRACT(MONTH FROM CURRENT_DATE)`,
          sql`EXTRACT(DAY   FROM MIN(${employmentHistory.startDate})::date) = EXTRACT(DAY   FROM CURRENT_DATE)`,
          // At least 1 full year
          sql`DATE_PART('year', AGE(CURRENT_DATE, MIN(${employmentHistory.startDate})::date)) >= 1`,
        )
      ));

    for (const u of anniversaryRows) {
      const name = formatShortName(u.lastName, u.firstName);
      await db
        .insert(feedPosts)
        .values({
          organizationId: orgId,
          authorId:       null,
          content:        `🎉 ${name} манай байгуулагад ${u.years} жил ажиллаж байна. Талархал илэрхийлье!`,
          type:           "auto",
          autoType:       "anniversary",
          subjectUserId:  u.userId,
          eventDate:      today,
        })
        .onConflictDoNothing();
    }

    // ── 3. New employees (profile created within last 7 days, active) ──
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const newEmployeeRows = await withOrg(orgId, (tx) => tx
      .select({
        userId:           employeeProfiles.userId,
        lastName:         users.lastName,
        firstName:        users.firstName,
        eventDate:        sql<string>`(${employeeProfiles.createdAt})::date::text`,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          eq(employeeProfiles.organizationId, orgId),
          eq(users.isActive, true),
          eq(employeeProfiles.profileStatus, "active"),
          gte(employeeProfiles.createdAt, sevenDaysAgo),
        )
      ));

    for (const u of newEmployeeRows) {
      const eventDate = u.eventDate;
      const name      = formatShortName(u.lastName, u.firstName);
      if (await recentAutoPostExists(orgId, "new_employee", u.userId)) continue;
      await db
        .insert(feedPosts)
        .values({
          organizationId: orgId,
          authorId:       null,
          content:        `👋 ${name} хамт олондоо нэгдлээ! Тавтай морил 🌟`,
          type:           "auto",
          autoType:       "new_employee",
          subjectUserId:  u.userId,
          eventDate,
        })
        .onConflictDoNothing();
    }

    // ── 4. Promotions (current appointment created within last 7 days) ──
    const promotionRows = await withOrg(orgId, (tx) => tx
      .select({
        userId:          employeeProfiles.userId,
        lastName:        users.lastName,
        firstName:       users.firstName,
        appointmentId:   employeeAppointments.id,
        employeeId:      employeeAppointments.employeeId,
        positionId:      employeeAppointments.positionId,
        appointedDate:   sql<string>`${employeeAppointments.appointedDate}::text`,
        eventDate:       sql<string>`(${employeeAppointments.createdAt})::date::text`,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          eq(employeeAppointments.organizationId, orgId),
          eq(users.isActive, true),
          eq(employeeAppointments.isCurrent, true),
          gte(employeeAppointments.createdAt, sevenDaysAgo),
        )
      ));

    for (const u of promotionRows) {
      // FEED-005: өмнөх (хаагдсан) томилгооноос албан тушаал бодитоор өөрчлөгдсөн үед л
      const [prev] = await withOrg(orgId, (tx) => tx
        .select({ positionId: employeeAppointments.positionId, endDate: sql<string | null>`${employeeAppointments.endDate}::text` })
        .from(employeeAppointments)
        .where(and(
          eq(employeeAppointments.employeeId, u.employeeId),
          eq(employeeAppointments.isCurrent, false),
          ne(employeeAppointments.id, u.appointmentId),
        ))
        .orderBy(desc(employeeAppointments.appointedDate), desc(employeeAppointments.createdAt))
        .limit(1));
      if (!isPositionChange({ positionId: u.positionId, appointedDate: u.appointedDate }, prev ?? null)) continue;
      if (await recentAutoPostExists(orgId, "promotion", u.userId)) continue;
      const eventDate = u.eventDate;
      const name      = formatShortName(u.lastName, u.firstName);
      await db
        .insert(feedPosts)
        .values({
          organizationId: orgId,
          authorId:       null,
          content:        `⬆️ ${name}-г шинэ албан тушаалд томилогдсонд баяр хүргэе!`,
          type:           "auto",
          autoType:       "promotion",
          subjectUserId:  u.userId,
          eventDate,
        })
        .onConflictDoNothing();
    }

    revalidatePath("/feed");
  } catch {
    // Never surface errors to the layout
  }
}
