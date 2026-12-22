"use server";

/** MP-01 attendance — correction requests (employee) and their review (manager scope). */

import { revalidatePath } from "next/cache";
import { requireSession, getSessionOrgId, AuthError } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { notify, notifyMany } from "@/lib/notify";
import { correctionRequestSchema, correctionReviewSchema, timesheetQuerySchema } from "@/lib/validators/attendance";
import { resolveAttendanceScope, isAttendanceManager } from "@/lib/attendance/scope";
import {
  requestCorrectionCore, reviewCorrectionCore, findCorrectionManagers, listCorrectionsCore, type CorrectionRow,
} from "@/lib/attendance/corrections";
import { getTimesheetCore, type Timesheet } from "@/lib/attendance/timesheet-load";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

export async function requestCorrection(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireModule("attendance");
  const parsed = correctionRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const out = await requestCorrectionCore({ orgId, userId: session.user.id, data: parsed.data });
    if (!out.ok) {
      return { ok: false, error: out.error, fieldErrors: out.field ? { [out.field]: out.error } : undefined };
    }
    const managers = await findCorrectionManagers(orgId, session.user.id);
    void notifyMany({
      organizationId: orgId, userIds: managers, actorId: session.user.id, type: "attendance_correction",
      title: "Ирцийн засварын хүсэлт",
      body: (actor) => `${actor} ${parsed.data.workDate} өдрийн ирцийн засвар хүссэн байна.`,
      link: "/attendance/corrections",
    });
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.correction_requested", targetType: "attendance_correction", targetId: out.id,
      summary: `Ирцийн засварын хүсэлт илгээлээ (${parsed.data.workDate})`,
      metadata: { workDate: parsed.data.workDate, requestedIn: parsed.data.requestedIn ?? null, requestedOut: parsed.data.requestedOut ?? null },
    });
    revalidatePath("/attendance/corrections");
    return { ok: true, data: { id: out.id } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("requestCorrection", err);
    return { ok: false, error: "Хүсэлт илгээхэд алдаа гарлаа." };
  }
}

export async function reviewCorrection(id: string, decision: "approved" | "rejected", note?: string): Promise<ActionResult> {
  await requireModule("attendance");
  const parsed = correctionReviewSchema.safeParse({ id, decision, note });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const scope = await resolveAttendanceScope(session.user.id, orgId);
    if (!isAttendanceManager(scope)) {
      return { ok: false, error: "Энэ үйлдлийг гүйцэтгэх эрх байхгүй. (attendance:manage)" };
    }
    const out = await reviewCorrectionCore({
      orgId, reviewerId: session.user.id, scope, id: parsed.data.id, decision: parsed.data.decision, note: parsed.data.note,
    });
    if (!out.ok) return { ok: false, error: out.error };
    const approved = out.decision === "approved";
    void notify({
      organizationId: orgId, userId: out.requesterId, actorId: session.user.id, type: "attendance_correction_review",
      title: approved ? "Ирцийн засвар батлагдлаа" : "Ирцийн засвар татгалзагдлаа",
      body: (actor) => `${actor} таны ${out.workDate} өдрийн ирцийн засварын хүсэлтийг ${approved ? "баталлаа" : "татгалзлаа"}.`,
      link: "/attendance/corrections",
    });
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: approved ? "attendance.correction_approved" : "attendance.correction_rejected",
      targetType: "attendance_correction", targetId: parsed.data.id,
      summary: approved ? "Ирцийн засварыг баталлаа" : "Ирцийн засварыг татгалзлаа",
      metadata: { userId: out.requesterId, workDate: out.workDate, note: parsed.data.note ?? null },
    });
    revalidatePath("/attendance/corrections");
    revalidatePath("/attendance");
    revalidatePath("/attendance/report");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("reviewCorrection", err);
    return { ok: false, error: "Шийдвэр хадгалахад алдаа гарлаа." };
  }
}

export async function listCorrections(status?: "pending" | "approved" | "rejected"): Promise<ActionResult<{ mine: CorrectionRow[]; inScope: CorrectionRow[] }>> {
  await requireModule("attendance");
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const scope = await resolveAttendanceScope(session.user.id, orgId);
    const [mine, inScope] = await Promise.all([
      listCorrectionsCore({ orgId, userId: session.user.id, status }),
      isAttendanceManager(scope) ? listCorrectionsCore({ orgId, scope, status }) : Promise.resolve([]),
    ]);
    return { ok: true, data: { mine, inScope } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("listCorrections", err);
    return { ok: false, error: "Жагсаалт уншихад алдаа гарлаа." };
  }
}

/** Timesheet for the signed-in manager (scope-filtered). */
export async function getTimesheet(month: string, unitId?: string): Promise<ActionResult<Timesheet>> {
  await requireModule("attendance");
  const parsed = timesheetQuerySchema.safeParse({ month, unitId });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу утга." };
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const scope = await resolveAttendanceScope(session.user.id, orgId);
    if (!isAttendanceManager(scope)) return { ok: false, error: "Энэ үйлдлийг гүйцэтгэх эрх байхгүй. (attendance:manage)" };
    return { ok: true, data: await getTimesheetCore({ orgId, scope, month: parsed.data.month, unitId: parsed.data.unitId }) };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("getTimesheet", err);
    return { ok: false, error: "Табель уншихад алдаа гарлаа." };
  }
}
