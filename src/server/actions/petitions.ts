"use server";

/** MP-19 petitions — thin actions over src/lib/petitions/core.ts. Notifications and audit rows never hold citizen data. */

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requirePermission, requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { notifyMany } from "@/lib/notify";
import { PETITION_DAY_MODE_LABELS, PETITION_KIND_LABELS } from "@/db/schema/petitions";
import {
  answerPetitionSchema, assignPetitionSchema, editPetitionSchema, petitionDueSchema, petitionIdSchema, petitionReasonSchema,
  petitionSettingsSchema, petitionTopicSchema, registerPetitionSchema,
} from "@/lib/validators/petitions";
import { resolvePetitionAccess } from "@/lib/petitions/scope";
import {
  answerPetitionCore, assignPetitionCore, changePetitionDueCore, closePetitionCore, editPetitionCore, petitionManagers, petitionUnitManagers,
  registerPetitionCore, rejectPetitionCore, reopenPetitionCore, savePetitionSettingsCore, savePetitionTopicCore, startPetitionCore, type PetitionChange,
} from "@/lib/petitions/core";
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

function audit(a: A, action: string, target: { type?: string; id?: string; label: string }, summary: string, metadata?: Record<string, unknown>) {
  void writeAuditLog({
    organizationId: a.orgId, actorUserId: a.userId, actorName: a.name, action: `petition.${action}`,
    targetType: target.type ?? "petition", targetId: target.id, targetLabel: target.label, summary, metadata,
  });
}

function refresh(id: string) {
  revalidatePath("/petitions");
  revalidatePath(`/petitions/${id}`);
  revalidatePath("/petitions/report");
  revalidatePath("/dashboard");
}

/** The change is already saved: a failed recipient lookup is only logged. */
const recipients = (find: Promise<string[]>) => find.catch((err): string[] => { logActionError("petitionRecipients", err); return []; });

function tell(a: A, p: { id: string; number: string; kindLabel: string }, userIds: string[], title: string, body: (name: string) => string) {
  void notifyMany({ organizationId: a.orgId, userIds, actorId: a.userId, type: "petition", title, body, link: `/petitions/${p.id}` });
}
const label = (p: { number: string; kindLabel: string }) => `${p.number} (${p.kindLabel.toLowerCase()})`;

export async function registerPetition(input: unknown): Promise<ActionResult<{ id: string; number: string }>> {
  await requireModule("petitions");
  const parsed = registerPetitionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    if (!(await resolvePetitionAccess(a.userId, a.orgId)).register) return { ok: false, error: "Өргөдөл бүртгэх эрхгүй байна." };
    const d = parsed.data;
    const out = await registerPetitionCore({ orgId: a.orgId, userId: a.userId, data: d });
    if (!out.ok) return refused(out);
    const p = { id: out.id, number: out.number, kindLabel: PETITION_KIND_LABELS[d.kind] };
    tell(a, p, await recipients(petitionManagers(a.orgId, d.subjectUserId ?? null)), "Шинэ өргөдөл бүртгэгдлээ", (n) => `${n} ${label(p)} бүртгэлээ. Хариуцагч хуваарилна уу.`);
    audit(a, "registered", { id: p.id, label: p.number }, `${label(p)} бүртгэлээ`, { attachments: d.attachments.length });
    refresh(p.id);
    return { ok: true, data: { id: p.id, number: p.number } };
  } catch (err) {
    logActionError("registerPetition", err);
    return { ok: false, error: actionErrorMessage(err, "Өргөдөл бүртгэхэд алдаа гарлаа.") };
  }
}

/** What every change shares after its own module and session check: validate → rights → core → notify → audit → refresh. */
async function run<S extends z.ZodType<{ id: string }>>(a: A, o: {
  name: string; schema: S; input: unknown; failed: string;
  core: (who: { orgId: string; userId: string; access: Awaited<ReturnType<typeof resolvePetitionAccess>> } & z.output<S>) => Promise<{ ok: true; petition: PetitionChange } | Fail>;
  done: (a: A, p: PetitionChange, d: z.output<S>) => Promise<void> | void;
}): Promise<ActionResult> {
  const parsed = o.schema.safeParse(o.input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const access = await resolvePetitionAccess(a.userId, a.orgId);
    const out = await o.core({ ...parsed.data, orgId: a.orgId, userId: a.userId, access });
    if (!out.ok) return refused(out);
    await o.done(a, out.petition, parsed.data);
    refresh(out.petition.id);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError(o.name, err);
    return { ok: false, error: actionErrorMessage(err, o.failed) };
  }
}

export async function editPetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "editPetition", schema: editPetitionSchema, input, failed: "Хадгалахад алдаа гарлаа.",
    core: ({ orgId, userId, access, ...data }) => editPetitionCore({ orgId, userId, access, id: data.id, data }),
    done: (a, p) => audit(a, "edited", { id: p.id, label: p.number }, `${label(p)} мэдээллийг заслаа`),
  });
}

export async function assignPetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "assignPetition", schema: assignPetitionSchema, input, failed: "Хуваарилахад алдаа гарлаа.", core: assignPetitionCore,
    done: async (a, p) => {
      const to = p.assigneeId ? [p.assigneeId] : await recipients(petitionUnitManagers(a.orgId, p.orgUnitId!, p.subjectUserId));
      tell(a, p, to, p.assigneeId ? "Танд өргөдөл хуваарилагдлаа" : "Танай нэгжид өргөдөл хуваарилагдлаа", (n) => `${n} ${label(p)} хуваарилав.`);
      audit(a, "assigned", { id: p.id, label: p.number }, `${label(p)} хуваарилав`, { assigneeId: p.assigneeId, orgUnitId: p.orgUnitId });
    },
  });
}

export async function startPetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "startPetition", schema: petitionIdSchema, input, failed: "Төлөв өөрчлөхөд алдаа гарлаа.", core: startPetitionCore,
    done: (a, p) => audit(a, "started", { id: p.id, label: p.number }, `${label(p)} дээр ажиллаж эхэллээ`),
  });
}

export async function changePetitionDue(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "changePetitionDue", schema: petitionDueSchema, input, failed: "Хугацаа өөрчлөхөд алдаа гарлаа.", core: changePetitionDueCore,
    done: (a, p, d) => {
      if (p.assigneeId) tell(a, p, [p.assigneeId], "Өргөдлийн хугацаа өөрчлөгдлөө", (n) => `${n} ${label(p)} хариу өгөх хугацааг ${d.dueDate} болголоо.`);
      audit(a, "due_changed", { id: p.id, label: p.number }, `${label(p)} хугацааг ${d.dueDate} болголоо`);
    },
  });
}

export async function answerPetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "answerPetition", schema: answerPetitionSchema, input, failed: "Хариу хадгалахад алдаа гарлаа.", core: answerPetitionCore,
    done: async (a, p, d) => {
      const to = [p.registeredBy, ...(await recipients(petitionManagers(a.orgId, p.subjectUserId)))].filter((u) => u !== p.subjectUserId);
      tell(a, p, to, "Өргөдөлд хариу бичигдлээ", (n) => `${n} ${label(p)} хариуг бичлээ.`);
      audit(a, "answered", { id: p.id, label: p.number }, `${label(p)} хариуг бичлээ`, { attachments: d.attachments.length });
    },
  });
}

export async function reopenPetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "reopenPetition", schema: petitionReasonSchema, input, failed: "Дахин нээхэд алдаа гарлаа.", core: reopenPetitionCore,
    done: (a, p) => {
      if (p.assigneeId) tell(a, p, [p.assigneeId], "Өргөдөл дахин нээгдлээ", (n) => `${n} ${label(p)} хариуг буцаалаа. Шалтгааныг уншиж, дахин хариу бичнэ үү.`);
      audit(a, "reopened", { id: p.id, label: p.number }, `${label(p)} дахин нээлээ`);
    },
  });
}

export async function closePetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "closePetition", schema: petitionIdSchema, input, failed: "Хаахад алдаа гарлаа.", core: closePetitionCore,
    done: (a, p) => audit(a, "closed", { id: p.id, label: p.number }, `${label(p)} хаалаа`),
  });
}

export async function rejectPetition(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  return run(await actor(), {
    name: "rejectPetition", schema: petitionReasonSchema, input, failed: "Хадгалахад алдаа гарлаа.", core: rejectPetitionCore,
    done: (a, p) => {
      const to = [p.registeredBy, p.assigneeId].filter((u): u is string => !!u && u !== p.subjectUserId);
      tell(a, p, to, "Өргөдөл хамаарахгүй гэж тэмдэглэгдлээ", (n) => `${n} ${label(p)} манай байгууллагад хамаарахгүй гэж тэмдэглэлээ.`);
      audit(a, "rejected", { id: p.id, label: p.number }, `${label(p)} хамаарахгүй гэж тэмдэглэлээ`);
    },
  });
}

export async function savePetitionSettings(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  await requirePermission("petition:manage");
  const parsed = petitionSettingsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    await savePetitionSettingsCore({ orgId: a.orgId, userId: a.userId, data: parsed.data });
    const d = parsed.data;
    audit(a, "settings", { type: "petition_settings", label: "Тохиргоо" }, `Хариу өгөх хугацааг ${d.dueDays} (${PETITION_DAY_MODE_LABELS[d.dayMode].toLowerCase()}) болголоо`, d);
    revalidatePath("/petitions", "layout");
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("savePetitionSettings", err);
    return { ok: false, error: actionErrorMessage(err, "Тохиргоо хадгалахад алдаа гарлаа.") };
  }
}

export async function savePetitionTopic(input: unknown): Promise<ActionResult> {
  await requireModule("petitions");
  await requirePermission("petition:manage");
  const parsed = petitionTopicSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const a = await actor();
    const out = await savePetitionTopicCore({ orgId: a.orgId, data: parsed.data });
    if (!out.ok) return refused(out);
    audit(a, "topic", { type: "petition_topic", id: out.id, label: parsed.data.name }, `«${parsed.data.name}» сэдвийг хадгаллаа`, { isActive: parsed.data.isActive });
    revalidatePath("/petitions", "layout");
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("savePetitionTopic", err);
    return { ok: false, error: actionErrorMessage(err, "Сэдэв хадгалахад алдаа гарлаа.") };
  }
}
