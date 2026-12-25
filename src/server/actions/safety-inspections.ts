"use server";

/** MP-22 part B — thin actions over src/lib/safety/inspections.ts. */

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { notifyMany } from "@/lib/notify";
import { checklistActiveSchema, checklistSchema, inspectionActionSchema, inspectionAnswersSchema, inspectionIdSchema, startInspectionSchema } from "@/lib/validators/safety-inspections";
import { safetyManagers } from "@/lib/safety/core";
import * as core from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

type Invalid = Extract<ActionResult, { ok: false }>;
const invalid = (issues: z.core.$ZodIssue[]): Invalid => ({ ok: false, error: issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(issues) });
const refused = (r: { error: string; field?: string }): Invalid => ({ ok: false, error: r.error, fieldErrors: r.field ? { [r.field]: r.error } : undefined });

async function actor() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  return { orgId, userId: session.user.id, name: session.user.name ?? null, access: await resolveSafetyAccess(session.user.id, orgId) };
}
type A = Awaited<ReturnType<typeof actor>>;
const who = ({ orgId, userId, access }: A) => ({ orgId, userId, access });

function audit(a: A, targetType: "hse_checklist" | "hse_inspection", action: string, id: string, title: string, summary: string, metadata?: Record<string, unknown>) {
  void writeAuditLog({ organizationId: a.orgId, actorUserId: a.userId, actorName: a.name, action: `hse.${action}`, targetType, targetId: id, targetLabel: title, summary: `«${title}» ${summary}`, metadata });
}
function refresh(id?: string) {
  revalidatePath("/safety/inspections");
  if (id) revalidatePath(`/safety/inspections/${id}`);
  revalidatePath("/safety/report");
  revalidatePath("/dashboard");
}
const failed = (name: string, err: unknown): Invalid => {
  logActionError(name, err);
  return { ok: false, error: actionErrorMessage(err, "Хадгалахад алдаа гарлаа.") };
};

export async function saveChecklist(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireModule("safety");
  const parsed = checklistSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const out = await core.saveChecklist({ ...who(a), data: parsed.data });
    if (!out.ok) return refused(out);
    audit(a, "hse_checklist", parsed.data.id ? "checklist_updated" : "checklist_created", out.id, parsed.data.title, parsed.data.id ? "хяналтын хуудсыг зассан" : "хяналтын хуудас үүсгэсэн");
    revalidatePath("/safety/checklists");
    revalidatePath(`/safety/checklists/${out.id}`);
    return { ok: true, data: { id: out.id } };
  } catch (err) { return failed("saveChecklist", err); }
}

export async function setChecklistActive(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const parsed = checklistActiveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const out = await core.setChecklistActive({ ...who(a), ...parsed.data });
    if (!out.ok) return refused(out);
    audit(a, "hse_checklist", "checklist_active", parsed.data.id, out.title, parsed.data.isActive ? "хяналтын хуудсыг идэвхжүүлсэн" : "хяналтын хуудсыг идэвхгүй болгосон");
    revalidatePath("/safety/checklists");
    return { ok: true, data: undefined };
  } catch (err) { return failed("setChecklistActive", err); }
}

export async function startInspection(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireModule("safety");
  const parsed = startInspectionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const out = await core.startInspection({ ...who(a), data: parsed.data });
    if (!out.ok) return refused(out);
    refresh();
    return { ok: true, data: { id: out.id } };
  } catch (err) { return failed("startInspection", err); }
}

/** Autosave: no audit row and no page refresh, it runs every few seconds. */
export async function saveInspectionAnswers(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const parsed = inspectionAnswersSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const out = await core.saveAnswers({ ...who(await actor()), ...parsed.data });
    return out.ok ? { ok: true, data: undefined } : refused(out);
  } catch (err) { return failed("saveInspectionAnswers", err); }
}

export async function finishInspection(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const parsed = inspectionAnswersSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const out = await core.finishInspection({ ...who(a), ...parsed.data });
    if (!out.ok) return out.problems ? { ok: false, error: out.error, fieldErrors: out.problems } : refused(out);
    if (out.score.no > 0) {
      const to = await safetyManagers(a.orgId, out.orgUnitId).catch((err): string[] => { logActionError("inspectionRecipients", err); return []; });
      if (to.length) void notifyMany({ organizationId: a.orgId, userIds: to, actorId: a.userId, type: "safety", title: `ХАБЭА-н үзлэгээр ${out.score.no} зөрчил илэрлээ`, body: (n) => `${n}: «${out.title}». Газар: ${out.location}.`, link: `/safety/inspections/${out.id}` });
    }
    audit(a, "hse_inspection", "inspection_finished", out.id, out.title, "үзлэгийг дуусгасан", { yes: out.score.yes, no: out.score.no, na: out.score.na });
    refresh(out.id);
    return { ok: true, data: undefined };
  } catch (err) { return failed("finishInspection", err); }
}

export async function discardInspection(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const parsed = inspectionIdSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const out = await core.discardInspection({ ...who(a), ...parsed.data });
    if (!out.ok) return refused(out);
    audit(a, "hse_inspection", "inspection_discarded", parsed.data.id, out.title, "дуусаагүй үзлэгийг устгасан");
    refresh();
    return { ok: true, data: undefined };
  } catch (err) { return failed("discardInspection", err); }
}

export async function addInspectionAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const parsed = inspectionActionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor(), d = parsed.data;
    const out = await core.addInspectionAction({ ...who(a), ...d });
    if (!out.ok) return refused(out);
    const { report: r } = out;
    void notifyMany({ organizationId: a.orgId, userIds: [d.assigneeId], actorId: a.userId, type: "safety", title: "Танд ХАБЭА-н арга хэмжээ өглөө", body: (n) => `${n}: «${d.title}». Хугацаа ${d.dueDate}.`, link: `/safety/${r.id}` });
    void writeAuditLog({
      organizationId: a.orgId, actorUserId: a.userId, actorName: a.name, action: "hse.action_added", targetType: "hse_report", targetId: r.id, targetLabel: r.number,
      summary: `${r.number}: үзлэгээс арга хэмжээ нэмсэн: ${d.title}`, metadata: { actionId: r.action?.id, assigneeId: d.assigneeId, dueDate: d.dueDate, inspectionId: out.inspectionId },
    });
    refresh(out.inspectionId);
    revalidatePath("/safety");
    revalidatePath(`/safety/${r.id}`);
    return { ok: true, data: undefined };
  } catch (err) { return failed("addInspectionAction", err); }
}
