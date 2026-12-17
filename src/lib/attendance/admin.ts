/**
 * MP-01 admin cores (settings, QR secret, device ids). Not "use server": the actions in
 * server/actions/attendance-admin.ts add auth / audit / revalidate around these.
 * Request-path DB access relies on the routed `db`; outside a request wrap in `asOrg(orgId, …)`.
 */
import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { attendanceSettings, attendanceDeviceUsers } from "@/db/schema/attendance";
import type { AttendanceSettingsInput } from "@/lib/validators/attendance";
import { getAttendanceSettings } from "./load";

export const DEVICE_ID_TAKEN = "Энэ төхөөрөмжийн ID өөр ажилтанд оноогдсон";

export async function updateSettingsCore(orgId: string, v: AttendanceSettingsInput): Promise<void> {
  await getAttendanceSettings(orgId); // creates the row (with its QR secret) when missing
  await db.update(attendanceSettings).set({
    defaultStart: v.defaultStart,
    defaultEnd: v.defaultEnd,
    workWeekdays: v.workWeekdays,
    lateGraceMin: v.lateGraceMin,
    earlyGraceMin: v.earlyGraceMin,
    defaultBreakMin: v.defaultBreakMin,
    qrOnly: v.qrOnly,
    methodWeb: v.methods.web,
    methodQr: v.methods.qr,
    methodImport: v.methods.import,
    updatedAt: new Date(),
  }).where(eq(attendanceSettings.organizationId, orgId));
}

/** New random secret — every QR code issued so far stops verifying immediately. */
export async function rotateSecretCore(orgId: string): Promise<void> {
  await getAttendanceSettings(orgId);
  await db.update(attendanceSettings)
    .set({ qrSecret: randomBytes(32).toString("hex"), updatedAt: new Date() })
    .where(eq(attendanceSettings.organizationId, orgId));
}

export type DeviceUserRow = { userId: string; name: string; deviceUserId: string | null };

/** Active users of the org with their (optional) device id. */
export async function listDeviceUsersCore(orgId: string): Promise<DeviceUserRow[]> {
  const rows = await db.select({
    userId: users.id, lastName: users.lastName, firstName: users.firstName, deviceUserId: attendanceDeviceUsers.deviceUserId,
  }).from(users)
    .leftJoin(attendanceDeviceUsers, and(
      eq(attendanceDeviceUsers.userId, users.id), eq(attendanceDeviceUsers.organizationId, orgId),
    ))
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
    .orderBy(asc(users.lastName), asc(users.firstName));
  return rows.map((r) => ({ userId: r.userId, name: `${r.lastName} ${r.firstName}`.trim(), deviceUserId: r.deviceUserId }));
}

export type SetDeviceUserOutcome = { ok: true } | { ok: false; error: string; field?: "deviceUserId" };

/** At most one device id per user; an id held by another user is refused. `null` clears it. */
export async function setDeviceUserCore(orgId: string, userId: string, deviceUserId: string | null): Promise<SetDeviceUserOutcome> {
  const [u] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, orgId))).limit(1);
  if (!u) return { ok: false, error: "Ажилтан олдсонгүй." };

  if (deviceUserId === null) {
    await db.delete(attendanceDeviceUsers)
      .where(and(eq(attendanceDeviceUsers.organizationId, orgId), eq(attendanceDeviceUsers.userId, userId)));
    return { ok: true };
  }
  const [holder] = await db.select({ userId: attendanceDeviceUsers.userId }).from(attendanceDeviceUsers)
    .where(and(eq(attendanceDeviceUsers.organizationId, orgId), eq(attendanceDeviceUsers.deviceUserId, deviceUserId))).limit(1);
  if (holder && holder.userId !== userId) return { ok: false, error: DEVICE_ID_TAKEN, field: "deviceUserId" };
  try {
    await db.insert(attendanceDeviceUsers)
      .values({ organizationId: orgId, userId, deviceUserId })
      .onConflictDoUpdate({
        target: [attendanceDeviceUsers.organizationId, attendanceDeviceUsers.userId],
        set: { deviceUserId },
      });
  } catch (err) {
    // two admins racing for the same device id: the (org, device_user_id) UNIQUE decides
    if ((err as { code?: string; cause?: { code?: string } })?.code === "23505" ||
        (err as { cause?: { code?: string } })?.cause?.code === "23505") {
      return { ok: false, error: DEVICE_ID_TAKEN, field: "deviceUserId" };
    }
    throw err;
  }
  return { ok: true };
}
