"use server";

/**
 * MP-01 attendance — employee side: web check-in, today's card, "my month".
 * Only raw punches are stored; day status is computed on read (src/lib/attendance/).
 */

import { z } from "zod";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireSession, requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { punchDirectionSchema, monthSchema } from "@/lib/validators/attendance";
import { punchWebCore, punchQrCore } from "@/lib/attendance/punch";
import { getAttendanceSettings } from "@/lib/attendance/load";
import { qrToken, currentWindow, QR_WINDOW_MS } from "@/lib/attendance/qr-token";
import { loadMyToday, loadMyMonth, type MyToday } from "@/lib/attendance/my";
import type { DayResult } from "@/lib/attendance/types";
import { actionErrorMessage, logActionError, type ActionResult } from "./types";

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function punchWeb(direction: "in" | "out"): Promise<ActionResult<{ at: string }>> {
  await requireModule("attendance");
  const parsed = punchDirectionSchema.safeParse(direction);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу утга." };
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const outcome = await punchWebCore({ orgId, userId: session.user.id, direction: parsed.data, ip: await clientIp() });
    if (!outcome.ok) return { ok: false, error: outcome.error };
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.punch", targetType: "attendance_punch", targetId: session.user.id,
      summary: parsed.data === "in" ? "Вэбээр ирсэн цаг бүртгүүллээ" : "Вэбээр явсан цаг бүртгүүллээ",
      metadata: { source: "web", direction: parsed.data, at: outcome.at.toISOString() },
    });
    revalidatePath("/attendance");
    revalidatePath("/dashboard");
    return { ok: true, data: { at: outcome.at.toISOString() } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("punchWeb", err);
    return { ok: false, error: "Бүртгэхэд алдаа гарлаа. Дахин оролдоно уу." };
  }
}

export async function getMyToday(): Promise<ActionResult<MyToday>> {
  await requireModule("attendance");
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    return { ok: true, data: await loadMyToday(orgId, session.user.id) };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("getMyToday", err);
    return { ok: false, error: "Ирцийн мэдээлэл уншихад алдаа гарлаа." };
  }
}

export async function getMyMonth(month: string): Promise<ActionResult<DayResult[]>> {
  await requireModule("attendance");
  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу сар." };
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const days = await loadMyMonth(orgId, session.user.id, parsed.data);
    return { ok: true, data: days.map((d) => d.result) };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("getMyMonth", err);
    return { ok: false, error: "Ирцийн мэдээлэл уншихад алдаа гарлаа." };
  }
}

/** Kiosk screen: a fresh QR (SVG) for the current 30 s window. Requires attendance:kiosk. */
export async function getKioskQr(): Promise<ActionResult<{ svg: string; expiresAt: string; orgName: string }>> {
  await requireModule("attendance");
  try {
    await requirePermission("attendance:kiosk");
    const orgId = await getSessionOrgId();
    const settings = await getAttendanceSettings(orgId);
    if (!settings.methods.qr) return { ok: false, error: "QR бүртгэл идэвхгүй байна." };
    const win = currentWindow(new Date());
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const url = `${base}/attendance/qr?o=${orgId}&t=${qrToken(settings.qrSecret, orgId, win)}`;
    const svg = await QRCode.toString(url, { type: "svg", margin: 4 });
    const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
    return { ok: true, data: { svg, expiresAt: new Date((win + 1) * QR_WINDOW_MS).toISOString(), orgName: org?.name ?? "" } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("getKioskQr", err);
    return { ok: false, error: "QR үүсгэхэд алдаа гарлаа." };
  }
}

const qrPunchSchema = z.object({ orgId: z.string().uuid(), token: z.string().length(16) });

export async function punchQr(qrOrg: string, token: string): Promise<ActionResult<{ at: string }>> {
  await requireModule("attendance");
  const parsed = qrPunchSchema.safeParse({ orgId: qrOrg, token });
  if (!parsed.success) return { ok: false, error: "QR кодын хугацаа дууссан, дахин уншуулна уу." };
  try {
    const session = await requireSession(); // rejects inactive accounts
    const sessionOrg = await getSessionOrgId();
    const outcome = await punchQrCore({
      orgId: sessionOrg, claimedOrgId: parsed.data.orgId, userId: session.user.id, token: parsed.data.token, ip: await clientIp(),
    });
    if (!outcome.ok) return { ok: false, error: outcome.error };
    void writeAuditLog({
      organizationId: sessionOrg, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.punch", targetType: "attendance_punch", targetId: session.user.id,
      summary: "QR-аар цаг бүртгүүллээ",
      metadata: { source: "qr", direction: "auto", at: outcome.at.toISOString() },
    });
    revalidatePath("/attendance");
    revalidatePath("/dashboard");
    return { ok: true, data: { at: outcome.at.toISOString() } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("punchQr", err);
    return { ok: false, error: "Бүртгэхэд алдаа гарлаа. Дахин оролдоно уу." };
  }
}
