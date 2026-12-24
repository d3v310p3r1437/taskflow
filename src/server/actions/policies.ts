"use server";

/** MP-18 policies — thin actions over src/lib/policies/core.ts. */

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requirePermission, requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { notifyMany } from "@/lib/notify";
import { ackPolicySchema, createPolicySchema, policyIdSchema, savePolicyVersionSchema, updatePolicyInfoSchema } from "@/lib/validators/policies";
import {
  ackPolicyCore, archivePolicyCore, claimPolicyReminder, createPolicyCore, policyAudience, publishPolicyCore, saveVersionCore, updatePolicyInfoCore,
} from "@/lib/policies/core";
import { ubToday } from "@/lib/utils/tz";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

type Invalid = Extract<ActionResult, { ok: false }>;
const invalid = (issues: z.core.$ZodIssue[]): Invalid =>
  ({ ok: false, error: issues[0]?.message ?? "Буруу утга.", fieldErrors: zodFieldErrors(issues) });
const refused = (r: { error: string; field?: string }): Invalid =>
  ({ ok: false, error: r.error, fieldErrors: r.field ? { [r.field]: r.error } : undefined });

type Actor = { orgId: string; userId: string; name: string | null };
async function toActor(session: Awaited<ReturnType<typeof requireSession>>): Promise<Actor> {
  return { orgId: await getSessionOrgId(), userId: session.user.id, name: session.user.name ?? null };
}
/** Module on + policy:manage. */
async function manager(): Promise<Actor> {
  await requireModule("policies");
  return toActor(await requirePermission("policy:manage"));
}

function audit(a: Actor, action: string, id: string, label: string, summary: string, metadata?: Record<string, unknown>) {
  void writeAuditLog({
    organizationId: a.orgId, actorUserId: a.userId, actorName: a.name, action: `policy.${action}`,
    targetType: "policy", targetId: id, targetLabel: label, summary, metadata,
  });
}
function refresh(id: string) {
  revalidatePath("/policies");
  revalidatePath(`/policies/${id}`);
  revalidatePath(`/policies/${id}/report`);
  revalidatePath("/dashboard");
}

export async function createPolicy(input: unknown): Promise<ActionResult<{ id: string }>> {
  const a = await manager();
  const parsed = createPolicySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const out = await createPolicyCore({ ...a, data: parsed.data });
    if (!out.ok) return refused(out);
    audit(a, "created", out.id, parsed.data.title, `«${parsed.data.title}» журмын ноорог үүсгэлээ`);
    refresh(out.id);
    return { ok: true, data: { id: out.id } };
  } catch (err) {
    logActionError("createPolicy", err);
    return { ok: false, error: actionErrorMessage(err, "Журам хадгалахад алдаа гарлаа.") };
  }
}

export async function updatePolicyInfo(input: unknown): Promise<ActionResult> {
  const a = await manager();
  const parsed = updatePolicyInfoSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const { id, ...data } = parsed.data;
    const out = await updatePolicyInfoCore({ orgId: a.orgId, id, data });
    if (!out.ok) return refused(out);
    audit(a, "updated", id, data.title, `«${data.title}» журмын мэдээлэл, хамрах хүрээг өөрчиллөө`, {
      everyone: data.everyone, unitIds: data.unitIds, positionIds: data.positionIds, ackDays: data.ackDays,
    });
    refresh(id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("updatePolicyInfo", err);
    return { ok: false, error: actionErrorMessage(err, "Журам хадгалахад алдаа гарлаа.") };
  }
}

export async function savePolicyVersion(input: unknown): Promise<ActionResult> {
  const a = await manager();
  const parsed = savePolicyVersionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const { policyId, ...data } = parsed.data;
    const out = await saveVersionCore({ ...a, policyId, data });
    if (!out.ok) return refused(out);
    audit(a, "draft_saved", policyId, out.title, `«${out.title}» журмын хувилбарын ноорог хадгаллаа`);
    refresh(policyId);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("savePolicyVersion", err);
    return { ok: false, error: actionErrorMessage(err, "Ноорог хадгалахад алдаа гарлаа.") };
  }
}

export async function publishPolicy(input: unknown): Promise<ActionResult> {
  const a = await manager();
  const parsed = policyIdSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const { id } = parsed.data;
    const out = await publishPolicyCore({ ...a, id });
    if (!out.ok) return refused(out);
    // Published already: a failed lookup must not look like a failed publish
    const userIds = await policyAudience(a.orgId, id).catch((err): string[] => { logActionError("policyAudience", err); return []; });
    const later = out.effectiveDate > ubToday();
    void notifyMany({
      organizationId: a.orgId, userIds, actorId: a.userId, type: "policy",
      title: out.versionNo === 1 ? "Шинэ журам" : "Журам шинэчлэгдлээ",
      body: (n) => `${n} «${out.title}» журмыг нийтэллээ.${later ? ` ${out.effectiveDate}-с мөрдөнө.` : ""}${out.requiresAck ? ` ${out.ackDays} хоногийн дотор танилцана уу.` : ""}`,
      link: `/policies/${id}`,
    });
    audit(a, "published", id, out.title, `«${out.title}» журмын ${out.versionNo}-р хувилбарыг нийтэллээ`, { versionNo: out.versionNo, effectiveDate: out.effectiveDate, requiresAck: out.requiresAck });
    refresh(id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("publishPolicy", err);
    return { ok: false, error: actionErrorMessage(err, "Нийтлэхэд алдаа гарлаа.") };
  }
}

export async function archivePolicy(input: unknown): Promise<ActionResult> {
  const a = await manager();
  const parsed = policyIdSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const { id } = parsed.data;
    const out = await archivePolicyCore({ orgId: a.orgId, id });
    if (!out.ok) return refused(out);
    audit(a, "archived", id, out.title, `«${out.title}» журмыг архивлалаа`);
    refresh(id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("archivePolicy", err);
    return { ok: false, error: actionErrorMessage(err, "Архивлахад алдаа гарлаа.") };
  }
}

export async function ackPolicy(input: unknown): Promise<ActionResult> {
  await requireModule("policies");
  const a = await toActor(await requireSession());
  const parsed = ackPolicySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const out = await ackPolicyCore({ ...a, ...parsed.data });
    if (!out.ok) return refused(out);
    if (out.first) audit(a, "acked", parsed.data.policyId, out.title, `«${out.title}» журмын ${out.versionNo}-р хувилбартай танилцлаа`, { versionNo: out.versionNo });
    refresh(parsed.data.policyId);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("ackPolicy", err);
    return { ok: false, error: actionErrorMessage(err, "Баталгаажуулахад алдаа гарлаа.") };
  }
}

export async function remindPolicy(input: unknown): Promise<ActionResult<{ count: number }>> {
  const a = await manager();
  const parsed = policyIdSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const { id } = parsed.data;
    const out = await claimPolicyReminder({ orgId: a.orgId, userId: a.userId, userName: a.name, id });
    if (!out.ok) return refused(out);
    void notifyMany({
      organizationId: a.orgId, userIds: out.userIds, actorId: a.userId, type: "policy",
      title: "Журамтай танилцана уу", body: (n) => `${n} сануулж байна: «${out.title}» журамтай танилцаж баталгаажуулна уу.`, link: `/policies/${id}`,
    });
    return { ok: true, data: { count: out.userIds.length } };
  } catch (err) {
    logActionError("remindPolicy", err);
    return { ok: false, error: actionErrorMessage(err, "Сануулга илгээхэд алдаа гарлаа.") };
  }
}
