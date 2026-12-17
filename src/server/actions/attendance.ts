"use server";

/**
 * MP-01 attendance — employee side: web check-in, today's card, "my month".
 * Only raw punches are stored; day status is computed on read (src/lib/attendance/).
 */

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireSession, getSessionOrgId, AuthError } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { punchDirectionSchema, monthSchema } from "@/lib/validators/attendance";
import { punchWebCore } from "@/lib/attendance/punch";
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
