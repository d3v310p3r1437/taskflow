"use server";

/** MP-22 safety — thin actions over src/lib/safety/core.ts. Notifications and audit rows never hold health data or a hidden reporter's name. */

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { notifyMany } from "@/lib/notify";
import { HSE_KIND_LABELS } from "@/db/schema/safety";
import {
  addInjurySchema, addSafetyActionSchema, assessSafetyReportSchema, changeSafetyActionSchema, createSafetyReportSchema, finishSafetyActionSchema, removeInjurySchema,
  safetyActionIdSchema, safetyActionReasonSchema, safetyFindingsSchema, safetyIdSchema, safetyReasonSchema,
} from "@/lib/validators/safety";
import { HIDDEN_REPORTER, isAccident } from "@/lib/safety/rules";
import { resolveSafetyAccess, type SafetyAccess } from "@/lib/safety/scope";
import * as core from "@/lib/safety/core";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

type Invalid = Extract<ActionResult, { ok: false }>;
type Fail = { ok: false; error: string; field?: string };
const invalid = (issues: z.core.$ZodIssue[]): Invalid =>
  ({ ok: false, error: issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(issues) });
const refused = (r: Fail): Invalid => ({ ok: false, error: r.error, fieldErrors: r.field ? { [r.field]: r.error } : undefined });

async function actor() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  return { orgId, userId: session.user.id, name: session.user.name ?? null };
}
type A = Awaited<ReturnType<typeof actor>>;

function audit(a: { orgId: string; userId: string | null; name: string | null }, action: string, r: { id: string; number: string }, summary: string, metadata?: Record<string, unknown>) {
  void writeAuditLog({
    organizationId: a.orgId, actorUserId: a.userId, actorName: a.name, action: `hse.${action}`,
    targetType: "hse_report", targetId: r.id, targetLabel: r.number, summary: `${r.number}: ${summary}`, metadata,
  });
}

function refresh(id: string) {
  revalidatePath("/safety");
  revalidatePath(`/safety/${id}`);
  revalidatePath("/safety/report");
  revalidatePath("/dashboard");
}

function tell(a: A, reportId: string, userIds: (string | null)[], title: string, body: string | ((name: string) => string)) {
  const to = userIds.filter((u): u is string => !!u);
  if (to.length) void notifyMany({ organizationId: a.orgId, userIds: to, actorId: a.userId, type: "safety", title, body, link: `/safety/${reportId}` });
}

export async function reportSafety(input: unknown): Promise<ActionResult<{ id: string; number: string }>> {
  await requireModule("safety");
  const parsed = createSafetyReportSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor(); // any employee may report
    const d = parsed.data;
    const out = await core.createSafetyReport({ orgId: a.orgId, userId: a.userId, data: d });
    if (!out.ok) return refused(out);
    // The report is already saved: a failed recipient lookup is only logged
    const to = await core.safetyManagers(a.orgId, d.orgUnitId ?? null).catch((err): string[] => { logActionError("safetyRecipients", err); return []; });
    const text = `${out.number}: ${HSE_KIND_LABELS[d.kind]}. Газар: ${d.location}.`;
    tell(a, out.id, to, isAccident(d.kind) ? `ЯАРАЛТАЙ: ${HSE_KIND_LABELS[d.kind].toLowerCase()}` : d.severity === "critical" ? "ЯАРАЛТАЙ: маш өндөр эрсдэл" : "ХАБЭА: шинэ мэдээлэл", d.hideReporter ? text : (n) => `${text} Мэдээлсэн: ${n}.`);
    audit(d.hideReporter ? { orgId: a.orgId, userId: null, name: HIDDEN_REPORTER } : a, "reported", out, `${HSE_KIND_LABELS[d.kind].toLowerCase()} мэдээллээ`, { severity: d.severity });
    refresh(out.id);
    return { ok: true, data: { id: out.id, number: out.number } };
  } catch (err) {
    logActionError("reportSafety", err);
    return { ok: false, error: actionErrorMessage(err, "Мэдээлэл илгээхэд алдаа гарлаа.") };
  }
}

/** What every change shares after its own module and session check: validate → rights → core → notify → audit → refresh. */
async function run<S extends z.ZodType>(a: A, o: {
  name: string; schema: S; input: unknown;
  core: (i: z.output<S> & { orgId: string; userId: string; access: SafetyAccess }) => Promise<{ ok: true; report: core.SafetyChange } | Fail>;
  done: (r: core.SafetyChange, d: z.output<S>) => void;
}): Promise<ActionResult> {
  const parsed = o.schema.safeParse(o.input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const access = await resolveSafetyAccess(a.userId, a.orgId);
    const out = await o.core({ ...(parsed.data as object), orgId: a.orgId, userId: a.userId, access } as z.output<S> & { orgId: string; userId: string; access: SafetyAccess });
    if (!out.ok) return refused(out);
    o.done(out.report, parsed.data);
    refresh(out.report.id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError(o.name, err);
    return { ok: false, error: actionErrorMessage(err, "Хадгалахад алдаа гарлаа.") };
  }
}

export async function assessSafety(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "assessSafety", schema: assessSafetyReportSchema, input, core: core.assessSafetyReport,
    done: (r) => {
      if (r.investigatorId !== r.previousInvestigatorId) tell(a, r.id, [r.investigatorId], "Танд ХАБЭА-н мэдээлэл судлан бүртгэх үүрэг өглөө", (n) => `${n} таныг ${r.number} мэдээллийг судлах хариуцагчаар томиллоо.`);
      audit(a, "assessed", r, "үнэлж, хариуцагч томилсон", { kind: r.kind, severity: r.severity, investigatorId: r.investigatorId });
    },
  });
}

export async function saveFindings(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, { name: "saveFindings", schema: safetyFindingsSchema, input, core: core.saveSafetyFindings, done: (r) => audit(a, "findings", r, "шалтгаан, дүгнэлт бичсэн") });
}

export async function addInjuryRecord(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "addInjuryRecord", schema: addInjurySchema, input,
    core: ({ orgId, userId, access, id, ...d }) => core.addInjury({ orgId, userId, access, id, injured: d }),
    done: (r) => audit(a, "injury_added", r, "осолдогч бүртгэсэн"),
  });
}

export async function removeInjuryRecord(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, { name: "removeInjuryRecord", schema: removeInjurySchema, input, core: core.removeInjury, done: (r) => audit(a, "injury_removed", r, "осолдогчийн бүртгэл хассан") });
}

export async function closeSafety(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "closeSafety", schema: safetyIdSchema, input, core: core.closeSafetyReport,
    done: (r) => { tell(a, r.id, [r.reportedBy], "Таны ХАБЭА-н мэдээллийг шийдвэрлэлээ", `${r.number} мэдээллийг судлан бүртгэж, хаалаа. Мэдээлсэнд баярлалаа.`); audit(a, "closed", r, "хаасан"); },
  });
}

export async function rejectSafety(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "rejectSafety", schema: safetyReasonSchema, input, core: core.rejectSafetyReport,
    done: (r, d) => { tell(a, r.id, [r.reportedBy], "Таны мэдээллийг үндэслэлгүй гэж үзлээ", `${r.number}. Шалтгаан: ${d.reason}`); audit(a, "rejected", r, "үндэслэлгүй гэж тэмдэглэсэн"); },
  });
}

export async function addSafetyAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "addSafetyAction", schema: addSafetyActionSchema, input, core: core.addSafetyAction,
    done: (r, d) => {
      tell(a, r.id, [d.assigneeId], "Танд ХАБЭА-н арга хэмжээ өглөө", (n) => `${n}: «${d.title}». Хугацаа ${d.dueDate}.`);
      audit(a, "action_added", r, `арга хэмжээ нэмсэн: ${d.title}`, { actionId: r.action?.id, assigneeId: d.assigneeId, dueDate: d.dueDate });
    },
  });
}

export async function changeSafetyAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "changeSafetyAction", schema: changeSafetyActionSchema, input, core: core.changeSafetyAction,
    done: (r, d) => {
      const moved = r.action && r.action.previousAssigneeId !== d.assigneeId;
      tell(a, r.id, [d.assigneeId], moved ? "Танд ХАБЭА-н арга хэмжээ өглөө" : "ХАБЭА-н арга хэмжээ өөрчлөгдлөө", (n) => `${n}: «${d.title}». Хугацаа ${d.dueDate}.`);
      audit(a, "action_changed", r, `арга хэмжээг өөрчилсөн: ${d.title}`, { actionId: d.actionId, assigneeId: d.assigneeId, dueDate: d.dueDate });
    },
  });
}

export async function finishSafetyAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "finishSafetyAction", schema: finishSafetyActionSchema, input, core: core.finishSafetyAction,
    done: (r, d) => {
      tell(a, r.id, [r.action!.createdBy, r.investigatorId], "Арга хэмжээг хийсэн, шалгана уу", (n) => `${n} «${r.action!.title}» арга хэмжээг хийсэн гэж тэмдэглэлээ.`);
      audit(a, "action_done", r, `арга хэмжээг хийсэн: ${r.action!.title}`, { actionId: d.actionId });
    },
  });
}

export async function verifySafetyAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "verifySafetyAction", schema: safetyActionIdSchema, input, core: core.verifySafetyAction,
    done: (r, d) => {
      tell(a, r.id, [r.action!.assigneeId], "Арга хэмжээг баталгаажууллаа", (n) => `${n} «${r.action!.title}» арга хэмжээг шалгаж, баталгаажууллаа.`);
      audit(a, "action_verified", r, `арга хэмжээг баталгаажуулсан: ${r.action!.title}`, { actionId: d.actionId });
    },
  });
}

export async function returnSafetyAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "returnSafetyAction", schema: safetyActionReasonSchema, input, core: core.returnSafetyAction,
    done: (r, d) => {
      tell(a, r.id, [r.action!.assigneeId], "Арга хэмжээг буцаалаа", (n) => `${n} «${r.action!.title}» арга хэмжээг буцаалаа. Шалтгаан: ${d.reason}`);
      audit(a, "action_returned", r, `арга хэмжээг буцаасан: ${r.action!.title}`, { actionId: d.actionId });
    },
  });
}

export async function cancelSafetyAction(input: unknown): Promise<ActionResult> {
  await requireModule("safety");
  const a = await actor();
  return run(a, {
    name: "cancelSafetyAction", schema: safetyActionReasonSchema, input, core: core.cancelSafetyAction,
    done: (r, d) => {
      tell(a, r.id, [r.action!.assigneeId], "Арга хэмжээг цуцаллаа", (n) => `${n} «${r.action!.title}» арга хэмжээг цуцаллаа.`);
      audit(a, "action_cancelled", r, `арга хэмжээг цуцалсан: ${r.action!.title}`, { actionId: d.actionId });
    },
  });
}
