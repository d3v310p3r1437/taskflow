// Layout-time background check. Deliberately NOT a "use server" module (SEC-001): the server
// layout passes the session user's own org; clients cannot invoke this.

import { and, eq, lt, isNotNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  employeeLeaves,
  employeeProfiles,
  notifications,
  userRoles,
  rolePermissions,
  permissions,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { formatShortName } from "@/lib/utils/format-short-name";

// ── In-memory daily guard ─────────────────────────────────────
// Per org, per process: prevents re-scanning all leaves on every page load.
// First visitor of the day triggers the check; subsequent visitors skip it.
// Cache resets on server restart — the TOCTOU-guarded update handles re-runs.
const orgDailyCache = new Map<string, string>(); // orgId → "YYYY-MM-DD"

// ХН хэрэглэгчид (hr:write) — автомат эргэлтийн мэдэгдэл хүлээн авагчид
async function getHrUserIds(orgId: string): Promise<string[]> {
  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .innerJoin(users, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(permissions.key, "hr:write"),
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
      ),
    ));
  return rows.map((r) => r.userId);
}

// ── checkLeaveReturns ─────────────────────────────────────────
// Чөлөөний "ажилд эргэх огноо" (expected_end_date) өнгөрсөн атлаа идэвхтэй хэвээр
// байгаа чөлөөг автоматаар дуусгаж, ажилтныг "идэвхтэй" болгоно.
//  - expected_end_date NULL (тодорхойгүй хугацаа) → автомат ХАСНА (ХН гараар шийднэ).
//  - actual_end_date = expected_end_date (систем хожуу ажилласан ч бодит огноо зөв).
//  - Тухайн ажилтанд өөр идэвхтэй чөлөө үлдвэл profile_status-ыг on_leave хэвээр орхино.
//  - Fail-safe: алдаа гарвал layout-руу гаргахгүй (feed-auto хэв маяг).
export async function checkLeaveReturns(
  _userId: string,
  orgId: string,
): Promise<void> {
  try {
    // PostgreSQL-ийн CURRENT_DATE — илрүүлэлт, cache key, actual_end_date бүгд нэг
    // timezone дээр байхын тулд (шөнө дунд давхардал сэргийлнэ).
    const pgResult = await db.execute(sql`SELECT CURRENT_DATE::text AS today`);
    const today: string = (pgResult[0] as { today: string }).today;

    if (orgDailyCache.get(orgId) === today) return;
    orgDailyCache.set(orgId, today);

    // Эргэх огноо өнгөрсөн, идэвхтэй чөлөөнүүд (тухайн байгууллагын)
    const expired = await db
      .select({
        leaveId:         employeeLeaves.id,
        profileId:       employeeLeaves.profileId,
        expectedEndDate: employeeLeaves.expectedEndDate,
        lastName:        users.lastName,
        firstName:       users.firstName,
      })
      .from(employeeLeaves)
      .innerJoin(employeeProfiles, eq(employeeLeaves.profileId, employeeProfiles.id))
      .leftJoin(users, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          eq(employeeLeaves.organizationId, orgId),
          eq(employeeLeaves.status, "active"),
          isNotNull(employeeLeaves.expectedEndDate),
          lt(employeeLeaves.expectedEndDate, sql`CURRENT_DATE`),
        ),
      );

    if (expired.length === 0) return;

    const returnedNames: string[] = [];

    for (const lv of expired) {
      const changed = await db.transaction(async (tx) => {
        // Чөлөөг дуусгах — actual_end_date = төлөвлөсөн эргэх огноо (CURRENT_DATE биш).
        // status шалгуур нь давхар ажиллалт (TOCTOU)-аас хамгаална.
        const ended = await tx
          .update(employeeLeaves)
          .set({ status: "ended", actualEndDate: lv.expectedEndDate, updatedAt: new Date() })
          .where(
            and(
              eq(employeeLeaves.id, lv.leaveId),
              eq(employeeLeaves.status, "active"),
            ),
          )
          .returning({ id: employeeLeaves.id });

        if (ended.length === 0) return false; // өөр процесс аль хэдийн дуусгасан

        // Өөр идэвхтэй чөлөө үлдээгүй бол л профайлыг идэвхтэй болгоно
        const [other] = await tx
          .select({ id: employeeLeaves.id })
          .from(employeeLeaves)
          .where(
            and(
              eq(employeeLeaves.profileId, lv.profileId),
              eq(employeeLeaves.status, "active"),
            ),
          )
          .limit(1);

        if (!other) {
          await tx
            .update(employeeProfiles)
            .set({ profileStatus: "active", updatedAt: new Date() })
            .where(
              and(
                eq(employeeProfiles.id, lv.profileId),
                eq(employeeProfiles.profileStatus, "on_leave"),
              ),
            );
        }
        return true;
      });

      if (!changed) continue;

      const name = formatShortName(lv.lastName, lv.firstName);
      returnedNames.push(name);

      void writeAuditLog({
        organizationId: orgId,
        actorUserId:    null,
        actorName:      "Систем (автомат)",
        action:         "leave.auto_return",
        targetType:     "employee_leave",
        targetId:       lv.leaveId,
        targetLabel:    name,
        summary:        `Чөлөө автоматаар дуусгавар болов (эргэх огноо ${lv.expectedEndDate}).`,
        metadata:       { profileId: lv.profileId, expectedEndDate: lv.expectedEndDate },
      });
    }

    // ХН-д нэгтгэсэн мэдэгдэл (нэг ажиллалтад олон эргэвэл ганц мэдэгдэл)
    if (returnedNames.length > 0) {
      const body =
        returnedNames.length === 1
          ? `${returnedNames[0]}-ийн чөлөө автоматаар дуусч идэвхтэй боллоо. Бүртгэлийг шалгана уу.`
          : `${returnedNames.length} ажилтны чөлөө автоматаар дуусч идэвхтэй боллоо (${returnedNames.join(", ")}). Бүртгэлийг шалгана уу.`;

      const hrIds = await getHrUserIds(orgId);
      if (hrIds.length > 0) {
        await withOrg(orgId, (tx) => tx.insert(notifications).values(hrIds.map((uid) => ({
          organizationId: orgId,
          userId:         uid,
          type:           "leave_auto_return",
          title:          "Чөлөө автоматаар дуусав",
          body,
          link:           "/hr",
        }))));
      }

      revalidatePath("/hr");
    }
  } catch {
    // Never surface errors to the layout
  }
}
