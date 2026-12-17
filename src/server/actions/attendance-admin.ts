"use server";

/** MP-01 attendance — admin: settings, QR secret rotation, device ids. Needs attendance:manage. */

import { revalidatePath } from "next/cache";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { attendanceSettingsSchema, deviceUserSchema, type AttendanceSettingsInput } from "@/lib/validators/attendance";
import { updateSettingsCore, rotateSecretCore, listDeviceUsersCore, setDeviceUserCore, type DeviceUserRow } from "@/lib/attendance/admin";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

export async function updateAttendanceSettings(input: unknown): Promise<ActionResult> {
  await requireModule("attendance");
  const parsed = attendanceSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  try {
    const session = await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    const v: AttendanceSettingsInput = parsed.data;
    await updateSettingsCore(orgId, v);
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.settings_updated", targetType: "attendance_settings", targetId: orgId,
      summary: "Ирцийн тохиргоо шинэчлэгдлээ", metadata: { ...v },
    });
    revalidatePath("/attendance/settings");
    revalidatePath("/attendance");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("updateAttendanceSettings", err);
    return { ok: false, error: "Тохиргоо хадгалахад алдаа гарлаа." };
  }
}

/** Invalidates every QR code issued so far (kiosk screens pick the new secret up on their next refresh). */
export async function rotateQrSecret(): Promise<ActionResult> {
  await requireModule("attendance");
  try {
    const session = await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    await rotateSecretCore(orgId);
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.qr_secret_rotated", targetType: "attendance_settings", targetId: orgId,
      summary: "QR кодын нууц түлхүүр шинэчлэгдлээ",
    });
    revalidatePath("/attendance/settings");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("rotateQrSecret", err);
    return { ok: false, error: "QR түлхүүр шинэчлэхэд алдаа гарлаа." };
  }
}

export async function listDeviceUsers(): Promise<ActionResult<DeviceUserRow[]>> {
  await requireModule("attendance");
  try {
    await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    return { ok: true, data: await listDeviceUsersCore(orgId) };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("listDeviceUsers", err);
    return { ok: false, error: "Жагсаалт уншихад алдаа гарлаа." };
  }
}

export async function setDeviceUser(userId: string, deviceUserId: string | null): Promise<ActionResult> {
  await requireModule("attendance");
  const parsed = deviceUserSchema.safeParse({ userId, deviceUserId: deviceUserId === null || deviceUserId.trim() === "" ? null : deviceUserId });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  try {
    const session = await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    const out = await setDeviceUserCore(orgId, parsed.data.userId, parsed.data.deviceUserId);
    if (!out.ok) {
      return { ok: false, error: out.error, fieldErrors: out.field ? { [out.field]: out.error } : undefined };
    }
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.device_id_set", targetType: "user", targetId: parsed.data.userId,
      summary: parsed.data.deviceUserId ? "Төхөөрөмжийн ID оноолоо" : "Төхөөрөмжийн ID-г цуцаллаа",
      metadata: { deviceUserId: parsed.data.deviceUserId },
    });
    revalidatePath("/attendance/settings");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("setDeviceUser", err);
    return { ok: false, error: "Төхөөрөмжийн ID хадгалахад алдаа гарлаа." };
  }
}
