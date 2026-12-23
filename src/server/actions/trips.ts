"use server";

/** MP-17 business trips — thin actions over src/lib/trips/core.ts. */

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { notifyMany } from "@/lib/notify";
import { createTripSchema, reviewTripSchema, cancelTripSchema, reportTripSchema } from "@/lib/validators/trips";
import { resolveTripScope } from "@/lib/trips/scope";
import { cancelTripCore, createTripCore, findTripReviewers, reportTripCore, reviewTripCore, type TripChange } from "@/lib/trips/core";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

type Invalid = Extract<ActionResult, { ok: false }>;
const invalid = (issues: z.core.$ZodIssue[]): Invalid =>
  ({ ok: false, error: issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(issues) });
const refused = (r: { error: string; field?: string }): Invalid =>
  ({ ok: false, error: r.error, fieldErrors: r.field ? { [r.field]: r.error } : undefined });
const days = (t: { startDate: string; endDate: string }) => (t.startDate === t.endDate ? t.startDate : `${t.startDate} – ${t.endDate}`);

async function actor() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  return { orgId, userId: session.user.id, name: session.user.name ?? null };
}

function audit(a: Awaited<ReturnType<typeof actor>>, action: string, id: string, label: string, summary: string, metadata?: Record<string, unknown>) {
  void writeAuditLog({
    organizationId: a.orgId, actorUserId: a.userId, actorName: a.name, action: `trip.${action}`,
    targetType: "business_trip", targetId: id, targetLabel: label, summary, metadata,
  });
}

function refresh(id: string) {
  revalidatePath("/trips");
  revalidatePath(`/trips/${id}`);
  revalidatePath("/attendance");
  revalidatePath("/attendance/report");
}

/** Reviewers to notify; the change itself is already saved, so a failed lookup is only logged. */
const reviewers = (orgId: string, requestedBy: string, memberIds: string[]) =>
  findTripReviewers(orgId, requestedBy, memberIds).catch((err): string[] => { logActionError("findTripReviewers", err); return []; });

/** Everyone on the trip and its requester. */
const parties = (t: TripChange) => [t.requestedBy, ...t.memberIds];

export async function createTrip(input: unknown): Promise<ActionResult<{ id: string; onLeave: string[] }>> {
  await requireModule("trips");
  const parsed = createTripSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const d = parsed.data;
    const out = await createTripCore({ orgId: a.orgId, userId: a.userId, data: d });
    if (!out.ok) return refused(out);
    const link = `/trips/${out.id}`;
    void notifyMany({
      organizationId: a.orgId, userIds: await reviewers(a.orgId, a.userId, d.memberIds), actorId: a.userId, type: "trip_request",
      title: "Томилолтын хүсэлт", body: (n) => `${n} «${d.destination}» томилолтын хүсэлт илгээлээ (${days(d)}).`, link,
    });
    void notifyMany({
      organizationId: a.orgId, userIds: d.memberIds, actorId: a.userId, type: "trip_member",
      title: "Томилолтод нэмэгдлээ", body: (n) => `${n} таныг «${d.destination}» томилолтын хүсэлтэд нэмлээ (${days(d)}).`, link,
    });
    audit(a, "requested", out.id, d.destination, `«${d.destination}» томилолтын хүсэлт гаргалаа (${days(d)})`, { memberIds: d.memberIds });
    refresh(out.id);
    return { ok: true, data: { id: out.id, onLeave: out.onLeave } };
  } catch (err) {
    logActionError("createTrip", err);
    return { ok: false, error: actionErrorMessage(err, "Хүсэлт илгээхэд алдаа гарлаа.") };
  }
}

export async function reviewTrip(input: unknown): Promise<ActionResult> {
  await requireModule("trips");
  const parsed = reviewTripSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const { id, decision, note } = parsed.data;
    const out = await reviewTripCore({ ...a, scope: await resolveTripScope(a.userId, a.orgId), id, decision, note });
    if (!out.ok) return refused(out);
    const ok = decision === "approved";
    void notifyMany({
      organizationId: a.orgId, userIds: parties(out.trip), actorId: a.userId, type: "trip_review",
      title: ok ? "Томилолт батлагдлаа" : "Томилолт татгалзагдлаа",
      body: (n) => `${n} «${out.trip.destination}» томилолтыг ${ok ? "баталлаа" : "татгалзлаа"} (${days(out.trip)}).`, link: `/trips/${id}`,
    });
    audit(a, decision, id, out.trip.destination, `«${out.trip.destination}» томилолтыг ${ok ? "баталлаа" : "татгалзлаа"}`, { note: note ?? null });
    refresh(id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("reviewTrip", err);
    return { ok: false, error: actionErrorMessage(err, "Шийдвэр хадгалахад алдаа гарлаа.") };
  }
}

export async function cancelTrip(input: unknown): Promise<ActionResult> {
  await requireModule("trips");
  const parsed = cancelTripSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const { id, reason } = parsed.data;
    const out = await cancelTripCore({ ...a, scope: await resolveTripScope(a.userId, a.orgId), id, reason });
    if (!out.ok) return refused(out);
    void notifyMany({
      organizationId: a.orgId, userIds: parties(out.trip), actorId: a.userId, type: "trip_cancelled",
      title: "Томилолт цуцлагдлаа", body: (n) => `${n} «${out.trip.destination}» томилолтыг цуцаллаа (${days(out.trip)}).`, link: `/trips/${id}`,
    });
    audit(a, "cancelled", id, out.trip.destination, `«${out.trip.destination}» томилолтыг цуцаллаа`, { reason });
    refresh(id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("cancelTrip", err);
    return { ok: false, error: actionErrorMessage(err, "Цуцлахад алдаа гарлаа.") };
  }
}

export async function reportTrip(input: unknown): Promise<ActionResult> {
  await requireModule("trips");
  const parsed = reportTripSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const { id, report, attachments } = parsed.data;
    const out = await reportTripCore({ ...a, scope: await resolveTripScope(a.userId, a.orgId), id, report, attachments });
    if (!out.ok) return refused(out);
    void notifyMany({
      organizationId: a.orgId, userIds: [...(await reviewers(a.orgId, out.trip.requestedBy, out.trip.memberIds)), ...parties(out.trip)],
      actorId: a.userId, type: "trip_report",
      title: "Томилолтын тайлан", body: (n) => `${n} «${out.trip.destination}» томилолтын тайлан илгээлээ.`, link: `/trips/${id}`,
    });
    audit(a, "reported", id, out.trip.destination, `«${out.trip.destination}» томилолтын тайлан илгээлээ`, { attachments: attachments.length });
    refresh(id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("reportTrip", err);
    return { ok: false, error: actionErrorMessage(err, "Тайлан илгээхэд алдаа гарлаа.") };
  }
}
