"use server";

import { and, eq, desc, count } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  users,
  employeeProfiles,
  employeeChangeRequests,
  employeeLanguages,
  employeeFamily,
  employeeMilitary,
  employeeAwards,
  employeeWorks,
  employeeChildren,
  userRoles,
  roles,
  rolePermissions,
  permissions,
} from "@/db/schema";
import { revalidatePath } from "next/cache";
import { requireSession, requirePermission, getSessionOrgId, assertMayManageUser, allowWhileGated, getUserOrgId } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify, notifyMany } from "@/lib/notify";
import { contactAddressSchema, getEntityPayloadSchema } from "@/lib/validators/employee-change-requests";
import { parseRegisterNo, toDateInputValue } from "@/lib/utils/parse-register";
import { z } from "zod";
import { staleFields, isOwnRequest, canCancel, unacknowledgedStale } from "@/lib/hr/change-request-rules";

const idSchema = z.string().uuid();
/** Q-46(3): stale field → the current value the reviewer saw in the diff */
const ackSchema = z.record(z.string(), z.string().nullable()).default({});
import { zodFieldErrors, actionErrorMessage } from "./types";
import type { ActionResult } from "./types";

// ── Types ──────────────────────────────────────────────────────

export type PendingRequestRef = {
  id:         string;
  createdAt:  Date;
  entityType: string;
  action:     string;
  targetId:   string | null;
};

export type ChangeRequestRow = {
  id:              string;
  employeeId:      string;
  entityType:      string;
  action:          string;
  targetId:        string | null;
  payload:         Record<string, string | null>;
  oldPayload:      Record<string, string | null>;
  status:          string;
  createdAt:       Date;
  reviewNote:      string | null;
  reviewedAt:      Date | null;
  employeeName:    string;
  requestedByName: string;
  /** Q-46(3): the record now (null = no record) and the fields that changed since filing */
  current:         Record<string, string | null> | null;
  staleKeys:       string[];
  /** an update/delete target that no longer exists */
  targetMissing:   boolean;
  /** Q-46(2): the viewer filed this request or it is about their own record — they may not review it */
  isOwn:           boolean;
};

// ── Helpers ────────────────────────────────────────────────────

async function getHrUserIds(orgId: string): Promise<string[]> {
  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .innerJoin(users, eq(userRoles.userId, users.id))
    .where(
      and(
        eq(permissions.key, "hr:write"),
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
      )
    ));
  return rows.map((r) => r.userId);
}

async function getOwnProfile(userId: string) {
  const orgId = await getUserOrgId(userId);
  if (!orgId) return null;
  const [row] = await withOrg(orgId, (tx) => tx
    .select({
      id:                       employeeProfiles.id,
      organizationId:           employeeProfiles.organizationId,
      phone2:                   employeeProfiles.phone2,
      emergencyContactName:     employeeProfiles.emergencyContactName,
      emergencyContactRelation: employeeProfiles.emergencyContactRelation,
      emergencyContactPhone:    employeeProfiles.emergencyContactPhone,
      permanentAddress:         employeeProfiles.permanentAddress,
      temporaryAddress:         employeeProfiles.temporaryAddress,
    })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, userId))
    .limit(1));
  return row ?? null;
}

// Supersede pending requests for same (employeeId, entityType, action, targetId)
async function supersedePending(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  employeeId: string,
  entityType: string,
  action:     string,
  targetId:   string | null,
) {
  const conditions = [
    eq(employeeChangeRequests.employeeId,  employeeId),
    eq(employeeChangeRequests.entityType,  entityType),
    eq(employeeChangeRequests.action,      action),
    eq(employeeChangeRequests.status,      "pending"),
  ];
  if (targetId) {
    conditions.push(eq(employeeChangeRequests.targetId, targetId));
  }
  await tx
    .update(employeeChangeRequests)
    .set({ status: "superseded", updatedAt: new Date() })
    .where(and(...conditions));
}

type Q = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * The record a request is about, in the same string shape as `oldPayload`.
 * `null` = the row does not exist (deleted meanwhile, or military not created yet).
 */
async function loadSnapshot(
  q: Q,
  entityType: string,
  employeeId: string,
  targetId:   string | null,
): Promise<Record<string, string | null> | null> {
  if (entityType === "profile") {
    const [r] = await q.select({
      phone2:                   employeeProfiles.phone2,
      emergencyContactName:     employeeProfiles.emergencyContactName,
      emergencyContactRelation: employeeProfiles.emergencyContactRelation,
      emergencyContactPhone:    employeeProfiles.emergencyContactPhone,
      permanentAddress:         employeeProfiles.permanentAddress,
      temporaryAddress:         employeeProfiles.temporaryAddress,
    }).from(employeeProfiles).where(eq(employeeProfiles.id, employeeId)).limit(1);
    if (!r) return null;
    return {
      phone2:                   r.phone2                   ?? null,
      emergencyContactName:     r.emergencyContactName     ?? null,
      emergencyContactRelation: r.emergencyContactRelation ?? null,
      emergencyContactPhone:    r.emergencyContactPhone    ?? null,
      permanentAddress:         r.permanentAddress         ?? null,
      temporaryAddress:         r.temporaryAddress         ?? null,
    };
  }
  if (entityType === "military") {
    const [row] = await q.select().from(employeeMilitary)
      .where(eq(employeeMilitary.employeeId, employeeId)).limit(1);
    if (!row) return null;
    return {
      served:       row.served ? "true" : "false",
      militaryIdNo: row.militaryIdNo ?? null,
      serviceType:  row.serviceType  ?? null,
    };
  }
  if (!targetId) return null;
  switch (entityType) {
    case "language": {
      const [row] = await q.select().from(employeeLanguages)
        .where(and(eq(employeeLanguages.id, targetId), eq(employeeLanguages.employeeId, employeeId))).limit(1);
      if (!row) return null;
      return {
        language:  row.language,
        listening: row.listening  ?? null,
        speaking:  row.speaking   ?? null,
        reading:   row.reading    ?? null,
        writing:   row.writing    ?? null,
        examName:  row.examName   ?? null,
        examScore: row.examScore  ?? null,
        examDate:  row.examDate   ?? null,
      };
    }
    case "family": {
      const [row] = await q.select().from(employeeFamily)
        .where(and(eq(employeeFamily.id, targetId), eq(employeeFamily.employeeId, employeeId))).limit(1);
      if (!row) return null;
      return {
        category:     row.category,
        relationType: row.relationType,
        name:         row.name,
        birthYear:    row.birthYear?.toString() ?? null,
        birthPlace:   row.birthPlace  ?? null,
        occupation:   row.occupation  ?? null,
      };
    }
    case "award": {
      const [row] = await q.select().from(employeeAwards)
        .where(and(eq(employeeAwards.id, targetId), eq(employeeAwards.employeeId, employeeId))).limit(1);
      if (!row) return null;
      return {
        awardType:    row.awardType,
        awardName:    row.awardName,
        orderNo:      row.orderNo      ?? null,
        awardedDate:  row.awardedDate  ?? null,
        awardFileUrl: row.awardFileUrl ?? null,
      };
    }
    case "work": {
      const [row] = await q.select().from(employeeWorks)
        .where(and(eq(employeeWorks.id, targetId), eq(employeeWorks.employeeId, employeeId))).limit(1);
      if (!row) return null;
      return {
        workTitle:     row.workTitle,
        workType:      row.workType,
        publishedDate: row.publishedDate  ?? null,
        description:   row.description    ?? null,
      };
    }
    case "children": {
      const [row] = await q.select().from(employeeChildren)
        .where(and(eq(employeeChildren.id, targetId), eq(employeeChildren.employeeId, employeeId))).limit(1);
      if (!row) return null;
      return {
        lastName:              row.lastName,
        firstName:             row.firstName,
        registrationNo:        row.registrationNo ?? null,
        isForeign:             row.isForeign ? "true" : "false",
        foreignDocumentNumber: row.foreignDocumentNumber ?? null,
        birthDate:             row.birthDate      ?? null,
        gender:                row.gender         ?? null,
      };
    }
  }
  return null;
}

/**
 * Q-46(3) / HR-016: the record now and which of the request's fields changed since filing.
 * Only requests that overwrite or remove an existing record are compared (profile, military 1:1
 * upsert, update, delete). `targetMissing` = an update/delete target that no longer exists.
 */
async function staleInfo(
  q: Q,
  r: { entityType: string; action: string; employeeId: string; targetId: string | null; oldPayload: Record<string, string | null> },
): Promise<{ current: Record<string, string | null> | null; staleKeys: string[]; targetMissing: boolean }> {
  const touchesExisting = r.entityType === "profile" || r.entityType === "military"
    || r.action === "update" || r.action === "delete";
  if (!touchesExisting) return { current: null, staleKeys: [], targetMissing: false };
  const current = await loadSnapshot(q, r.entityType, r.employeeId, r.targetId);
  if (!current) {
    // military first-time request: no record then, none now → nothing to compare
    return { current: null, staleKeys: [], targetMissing: Object.keys(r.oldPayload).length > 0 };
  }
  return { current, staleKeys: staleFields(r.oldPayload, current), targetMissing: false };
}

// ── Employee: request a contact/address change (profile/update) ─

export async function requestProfileChange(
  data: unknown
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const userId  = session.user.id;

  const profile = await getOwnProfile(userId);
  if (!profile) return { ok: false, error: "Таны ажилтны бүртгэл олдсонгүй." };

  const parsed = contactAddressSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Оруулсан мэдээлэл буруу байна.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }

  const p = parsed.data;
  const payload: Record<string, string | null> = {
    phone2:                   p.phone2?.trim()                   || null,
    emergencyContactName:     p.emergencyContactName?.trim()     || null,
    emergencyContactRelation: p.emergencyContactRelation?.trim() || null,
    emergencyContactPhone:    p.emergencyContactPhone?.trim()    || null,
    permanentAddress:         p.permanentAddress?.trim()         || null,
    temporaryAddress:         p.temporaryAddress?.trim()         || null,
  };
  const oldPayload: Record<string, string | null> = {
    phone2:                   profile.phone2                   ?? null,
    emergencyContactName:     profile.emergencyContactName     ?? null,
    emergencyContactRelation: profile.emergencyContactRelation ?? null,
    emergencyContactPhone:    profile.emergencyContactPhone    ?? null,
    permanentAddress:         profile.permanentAddress         ?? null,
    temporaryAddress:         profile.temporaryAddress         ?? null,
  };

  const hasChange = (Object.keys(payload) as (keyof typeof payload)[]).some(
    (k) => (payload[k] ?? null) !== (oldPayload[k] ?? null)
  );
  if (!hasChange) return { ok: false, error: "Өөрчлөгдсөн мэдээлэл байхгүй байна." };

  await withOrg(profile.organizationId, async (tx) => {
    await supersedePending(tx, profile.id, "profile", "update", null);
    await tx.insert(employeeChangeRequests).values({
      employeeId:     profile.id,
      requestedBy:    userId,
      organizationId: profile.organizationId,
      entityType:     "profile",
      action:         "update",
      payload,
      oldPayload,
      status: "pending",
    });
  });

  void writeAuditLog({
    organizationId: profile.organizationId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "change_request.submitted",
    targetType: "employee_profile",
    targetId: profile.id,
    summary: "Холбоо/хаягийн мэдээлэл өөрчлөх хүсэлт илгээгдлээ",
    metadata: { entityType: "profile" },
  });
  const hrUserIds = await getHrUserIds(profile.organizationId);
  void notifyMany({
    organizationId: profile.organizationId,
    userIds:        hrUserIds,
    actorId:        userId,
    type:           "change_request_submitted",
    title:          "Мэдээлэл засах хүсэлт ирлээ",
    body:           (actor) => `[${actor}] холбоо/хаяг мэдээллийг өөрчлөх хүсэлт илгээлээ.`,
    link:           "/hr?tab=requests",
  });

  return { ok: true, data: undefined };
}

// ── Employee: generic entity change request ────────────────────

const ENTITY_TYPE_LABELS: Record<string, string> = {
  profile:  "Холбоо/хаяг",
  language: "Хэлний мэдээлэл",
  family:   "Гэр бүл, садан",
  military: "Цэргийн алба",
  award:    "Шагнал",
  work:     "Бүтээл",
  children: "Хүүхдийн мэдээлэл",
};

export async function requestEntityChange(
  entityType: string,
  action:     "add" | "update" | "delete",
  targetId:   string | null,
  payload:    Record<string, string | null>
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const userId  = session.user.id;

  const profile = await getOwnProfile(userId);
  if (!profile) return { ok: false, error: "Таны ажилтны бүртгэл олдсонгүй." };

  // Validate add/update payloads and store the parsed data, not the raw input (HR-004).
  // A delete request stores the record snapshot as its payload (display only).
  if (!getEntityPayloadSchema(entityType)) return { ok: false, error: "Тодорхойгүй entity төрөл." };
  let cleanPayload: Record<string, string | null> = {};
  if (action !== "delete") {
    const parsedPayload = getEntityPayloadSchema(entityType)!.safeParse(payload);
    if (!parsedPayload.success) {
      return {
        ok: false,
        error: "Мэдээлэл буруу байна.",
        fieldErrors: zodFieldErrors(parsedPayload.error.issues),
      };
    }
    cleanPayload = Object.fromEntries(
      Object.entries(parsedPayload.data as Record<string, unknown>)
        .map(([k, v]) => [k, v == null ? null : String(v)]),
    );
  }

  // Snapshot of the current record (oldPayload) for update/delete
  let oldPayload: Record<string, string | null> = {};
  if (action !== "add") {
    if (!targetId && entityType !== "military") {
      return { ok: false, error: "Бичлэгийн ID олдсонгүй." };
    }
    const snap = await withOrg(profile.organizationId, (tx) => loadSnapshot(tx, entityType, profile.id, targetId));
    // military may not exist yet (first-time request) — oldPayload stays {}
    if (!snap && entityType !== "military") return { ok: false, error: "Бичлэг олдсонгүй." };
    oldPayload = snap ?? {};
  }
  if (action === "delete") cleanPayload = oldPayload;

  await withOrg(profile.organizationId, async (tx) => {
    // Supersede for update/delete (add requests don't supersede each other)
    if (action === "update" || action === "delete") {
      await supersedePending(tx, profile.id, entityType, action, targetId);
    }
    await tx.insert(employeeChangeRequests).values({
      employeeId:     profile.id,
      requestedBy:    userId,
      organizationId: profile.organizationId,
      entityType,
      action,
      targetId:       targetId ?? undefined,
      payload:        cleanPayload,
      oldPayload,
      status: "pending",
    });
  });

  const entityLabel = ENTITY_TYPE_LABELS[entityType] ?? entityType;
  void writeAuditLog({
    organizationId: profile.organizationId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "change_request.submitted",
    targetType: "employee_profile",
    targetId: profile.id,
    summary: `"${entityLabel}" өөрчлөх хүсэлт илгээгдлээ`,
    metadata: { entityType, action },
  });
  const hrUserIds   = await getHrUserIds(profile.organizationId);
  void notifyMany({
    organizationId: profile.organizationId,
    userIds:        hrUserIds,
    actorId:        userId,
    type:           "change_request_submitted",
    title:          "Мэдээлэл засах хүсэлт ирлээ",
    body:           (actor) => `[${actor}] "${entityLabel}" мэдээллийг өөрчлөх хүсэлт илгээлээ.`,
    link:           "/hr?tab=requests",
  });

  return { ok: true, data: undefined };
}

// ── Employee: get own pending change requests ──────────────────

export async function getMyPendingChangeRequests(): Promise<PendingRequestRef[]> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const profile = await getOwnProfile(session.user.id);
  if (!profile) return [];

  const rows = await withOrg(profile.organizationId, (tx) => tx
    .select({
      id:         employeeChangeRequests.id,
      createdAt:  employeeChangeRequests.createdAt,
      entityType: employeeChangeRequests.entityType,
      action:     employeeChangeRequests.action,
      targetId:   employeeChangeRequests.targetId,
    })
    .from(employeeChangeRequests)
    .where(
      and(
        eq(employeeChangeRequests.employeeId, profile.id),
        eq(employeeChangeRequests.status,     "pending"),
      )
    )
    .orderBy(desc(employeeChangeRequests.createdAt)));

  return rows;
}

// ── HR: list pending change requests ──────────────────────────

export async function listPendingChangeRequests(): Promise<ChangeRequestRow[]> {
  const session = await requirePermission("hr:write");
  const orgId = await getSessionOrgId();

  const empUser = alias(users, "emp_user");
  const reqUser = alias(users, "req_user");

  const rows = await withOrg(orgId, (tx) => tx
    .select({
      id:          employeeChangeRequests.id,
      employeeId:  employeeChangeRequests.employeeId,
      entityType:  employeeChangeRequests.entityType,
      action:      employeeChangeRequests.action,
      targetId:    employeeChangeRequests.targetId,
      payload:     employeeChangeRequests.payload,
      oldPayload:  employeeChangeRequests.oldPayload,
      status:      employeeChangeRequests.status,
      createdAt:   employeeChangeRequests.createdAt,
      reviewNote:  employeeChangeRequests.reviewNote,
      reviewedAt:  employeeChangeRequests.reviewedAt,
      empLastName:  empUser.lastName,
      empFirstName: empUser.firstName,
      reqLastName:  reqUser.lastName,
      reqFirstName: reqUser.firstName,
      requestedBy:  employeeChangeRequests.requestedBy,
      ownerUserId:  employeeProfiles.userId,
    })
    .from(employeeChangeRequests)
    .innerJoin(employeeProfiles, eq(employeeChangeRequests.employeeId, employeeProfiles.id))
    .innerJoin(empUser, eq(employeeProfiles.userId, empUser.id))
    .innerJoin(reqUser, eq(employeeChangeRequests.requestedBy, reqUser.id))
    .where(
      and(
        eq(employeeChangeRequests.organizationId, orgId),
        eq(employeeChangeRequests.status, "pending"),
      )
    )
    .orderBy(desc(employeeChangeRequests.createdAt)));

  // One org transaction for every stale check (postgres-js queues the queries on it).
  return withOrg(orgId, (tx) => Promise.all(rows.map(async (r) => ({
    id:              r.id,
    employeeId:      r.employeeId,
    entityType:      r.entityType,
    action:          r.action,
    targetId:        r.targetId,
    payload:         r.payload    as Record<string, string | null>,
    oldPayload:      r.oldPayload as Record<string, string | null>,
    status:          r.status,
    createdAt:       r.createdAt,
    reviewNote:      r.reviewNote,
    reviewedAt:      r.reviewedAt,
    employeeName:    `${r.empLastName ?? ""} ${r.empFirstName ?? ""}`.trim(),
    requestedByName: `${r.reqLastName ?? ""} ${r.reqFirstName ?? ""}`.trim(),
    ...(await staleInfo(tx, r)),
    isOwn:           isOwnRequest(r, r.ownerUserId, session.user.id),
  }))));
}

// ── HR: get pending count (used by layout badge) ───────────────

export async function getPendingChangeRequestsCount(): Promise<number> {
  await requirePermission("hr:write");
  const orgId = await getSessionOrgId();
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ value: count() })
    .from(employeeChangeRequests)
    .where(
      and(
        eq(employeeChangeRequests.organizationId, orgId),
        eq(employeeChangeRequests.status, "pending"),
      )
    ));
  return row?.value ?? 0;
}

// ── HR: approve ────────────────────────────────────────────────

export async function approveChangeRequest(
  id:    string,
  note?: string,
  /** Q-46(3): stale field → the current value the reviewer saw in the diff and accepts overwriting */
  acknowledgedStale: Record<string, string | null> = {},
): Promise<ActionResult> {
  const session = await requirePermission("hr:write");
  const orgId   = await getSessionOrgId();
  const ack = ackSchema.safeParse(acknowledgedStale);
  if (!idSchema.safeParse(id).success || !ack.success) return { ok: false, error: "Хүсэлт олдсонгүй." };

  const [request] = await withOrg(orgId, (tx) => tx
    .select()
    .from(employeeChangeRequests)
    .where(eq(employeeChangeRequests.id, id))
    .limit(1));

  if (!request)                          return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (request.organizationId !== orgId)  return { ok: false, error: "Зөвшөөрөлгүй." };
  if (request.status !== "pending")      return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  // SEC-005: a super-admin's HR record may only be changed by a super-admin
  const [owner] = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, request.employeeId))
    .limit(1));
  // Q-46(2): no reviewing your own request
  if (isOwnRequest(request, owner?.userId, session.user.id)) {
    return { ok: false, error: "Өөрийн хүсэлтийг өөрөө шийдвэрлэх боломжгүй. Өөр ХН-ийн ажилтан шийдвэрлэнэ." };
  }
  if (owner?.userId) {
    try {
      await assertMayManageUser(session.user.id, owner.userId);
    } catch (err) {
      return { ok: false, error: actionErrorMessage(err) };
    }
  }

  const payload  = request.payload  as Record<string, string | null>;
  const now      = new Date();

  const txResult = await withOrg(orgId, async (tx) => {
    // HR-004: lock the request and require it to be still pending (concurrent approve/reject)
    const [claim] = await tx
      .select({ id: employeeChangeRequests.id })
      .from(employeeChangeRequests)
      .where(and(eq(employeeChangeRequests.id, id), eq(employeeChangeRequests.status, "pending")))
      .for("update");
    if (!claim) return { ok: false as const, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

    // ── Q-46(3) / HR-016: field-level stale check ─────────────
    // The record changed on fields this request overwrites → HR must have seen the diff
    // (the list shows it) and confirm those exact fields; unrelated edits never block.
    const info = await staleInfo(tx, request);
    if (info.targetMissing) {
      return { ok: false as const, error: "Хүсэлтэд хамаарах бичлэг устгагдсан байна. Хүсэлтийг татгалзана уу." };
    }
    const unacknowledged = unacknowledgedStale(info.staleKeys, info.current, ack.data);
    if (unacknowledged.length > 0) {
      return { ok: false as const, error: "Хүсэлт гаргаснаас хойш мэдээлэл өөрчлөгдсөн байна. Зөрүүг шалгаад дахин батална уу." };
    }
    const targetId = request.targetId;

    // ── Apply payload to the correct table ───────────────────
    switch (request.entityType) {

      case "profile": {
        const patch: Partial<typeof employeeProfiles.$inferInsert> = { updatedAt: now };
        if ("phone2"                   in payload) patch.phone2                   = payload.phone2;
        if ("emergencyContactName"     in payload) patch.emergencyContactName     = payload.emergencyContactName;
        if ("emergencyContactRelation" in payload) patch.emergencyContactRelation = payload.emergencyContactRelation;
        if ("emergencyContactPhone"    in payload) patch.emergencyContactPhone    = payload.emergencyContactPhone;
        if ("permanentAddress"         in payload) patch.permanentAddress         = payload.permanentAddress;
        if ("temporaryAddress"         in payload) patch.temporaryAddress         = payload.temporaryAddress;
        await tx.update(employeeProfiles).set(patch).where(eq(employeeProfiles.id, request.employeeId));
        break;
      }

      case "language": {
        if (request.action === "add") {
          await tx.insert(employeeLanguages).values({
            employeeId:     request.employeeId,
            organizationId: request.organizationId,
            language:  payload.language  ?? "",
            listening: payload.listening ?? undefined,
            speaking:  payload.speaking  ?? undefined,
            reading:   payload.reading   ?? undefined,
            writing:   payload.writing   ?? undefined,
            examName:  payload.examName  ?? undefined,
            examScore: payload.examScore ?? undefined,
            examDate:  payload.examDate  ?? undefined,
          });
        } else if (request.action === "update" && targetId) {
          await tx.update(employeeLanguages).set({
            language:   payload.language  ?? "",
            listening:  payload.listening ?? null,
            speaking:   payload.speaking  ?? null,
            reading:    payload.reading   ?? null,
            writing:    payload.writing   ?? null,
            examName:   payload.examName  ?? null,
            examScore:  payload.examScore ?? null,
            examDate:   payload.examDate  ?? null,
            updatedAt:  now,
          }).where(eq(employeeLanguages.id, targetId));
        } else if (request.action === "delete" && targetId) {
          await tx.delete(employeeLanguages).where(eq(employeeLanguages.id, targetId));
        }
        break;
      }

      case "family": {
        if (request.action === "add") {
          await tx.insert(employeeFamily).values({
            employeeId:     request.employeeId,
            organizationId: request.organizationId,
            category:     payload.category     ?? "ger_bul",
            relationType: payload.relationType ?? "",
            name:         payload.name         ?? "",
            birthYear:    payload.birthYear ? Number(payload.birthYear) : undefined,
            birthPlace:   payload.birthPlace   ?? undefined,
            occupation:   payload.occupation   ?? undefined,
          });
        } else if (request.action === "update" && targetId) {
          await tx.update(employeeFamily).set({
            category:     payload.category     ?? "ger_bul",
            relationType: payload.relationType ?? "",
            name:         payload.name         ?? "",
            birthYear:    payload.birthYear ? Number(payload.birthYear) : null,
            birthPlace:   payload.birthPlace   ?? null,
            occupation:   payload.occupation   ?? null,
            updatedAt:    now,
          }).where(eq(employeeFamily.id, targetId));
        } else if (request.action === "delete" && targetId) {
          await tx.delete(employeeFamily).where(eq(employeeFamily.id, targetId));
        }
        break;
      }

      case "military": {
        // Always upsert (1:1)
        const served = payload.served === "true";
        const existing = await tx.select({ id: employeeMilitary.id })
          .from(employeeMilitary)
          .where(eq(employeeMilitary.employeeId, request.employeeId))
          .limit(1);

        if (existing.length > 0) {
          await tx.update(employeeMilitary).set({
            served,
            militaryIdNo: payload.militaryIdNo ?? null,
            serviceType:  payload.serviceType  ?? null,
            updatedAt:    now,
          }).where(eq(employeeMilitary.employeeId, request.employeeId));
        } else {
          await tx.insert(employeeMilitary).values({
            employeeId:     request.employeeId,
            organizationId: request.organizationId,
            served,
            militaryIdNo: payload.militaryIdNo ?? undefined,
            serviceType:  payload.serviceType  ?? undefined,
          });
        }
        break;
      }

      case "award": {
        if (request.action === "add") {
          await tx.insert(employeeAwards).values({
            employeeId:     request.employeeId,
            organizationId: request.organizationId,
            awardType:    payload.awardType    ?? "tor",
            awardName:    payload.awardName    ?? "",
            orderNo:      payload.orderNo      ?? undefined,
            awardedDate:  payload.awardedDate  ?? undefined,
            awardFileUrl: payload.awardFileUrl ?? undefined,
          });
        } else if (request.action === "update" && targetId) {
          await tx.update(employeeAwards).set({
            awardType:    payload.awardType    ?? "tor",
            awardName:    payload.awardName    ?? "",
            orderNo:      payload.orderNo      ?? null,
            awardedDate:  payload.awardedDate  ?? null,
            awardFileUrl: payload.awardFileUrl ?? null,
            updatedAt:    now,
          }).where(eq(employeeAwards.id, targetId));
        } else if (request.action === "delete" && targetId) {
          await tx.delete(employeeAwards).where(eq(employeeAwards.id, targetId));
        }
        break;
      }

      case "work": {
        if (request.action === "add") {
          await tx.insert(employeeWorks).values({
            employeeId:     request.employeeId,
            organizationId: request.organizationId,
            workTitle:     payload.workTitle     ?? "",
            workType:      payload.workType      ?? "oguulel",
            publishedDate: payload.publishedDate ?? undefined,
            description:   payload.description   ?? undefined,
          });
        } else if (request.action === "update" && targetId) {
          await tx.update(employeeWorks).set({
            workTitle:     payload.workTitle     ?? "",
            workType:      payload.workType      ?? "oguulel",
            publishedDate: payload.publishedDate ?? null,
            description:   payload.description   ?? null,
            updatedAt:     now,
          }).where(eq(employeeWorks.id, targetId));
        } else if (request.action === "delete" && targetId) {
          await tx.delete(employeeWorks).where(eq(employeeWorks.id, targetId));
        }
        break;
      }

      case "children": {
        // Эцсийн эх сурвалж: Монгол бол register-ээс parse; Гадаад бол payload огноо/хүйс.
        const isForeign = payload.isForeign === "true";
        const foreignDocumentNumber = isForeign ? (payload.foreignDocumentNumber ?? null) : null;
        const registrationNo = isForeign ? null : (payload.registrationNo ?? null);
        let birthDate = payload.birthDate ?? undefined;
        let gender    = payload.gender    ?? undefined;
        if (!isForeign && registrationNo) {
          const reg = parseRegisterNo(registrationNo);
          if (reg) {
            birthDate = toDateInputValue(reg.birthDate);
            gender    = reg.gender;
          }
        }
        if (request.action === "add") {
          await tx.insert(employeeChildren).values({
            employeeId:     request.employeeId,
            organizationId: request.organizationId,
            lastName:       payload.lastName  ?? "",
            firstName:      payload.firstName ?? "",
            registrationNo: registrationNo ?? undefined,
            isForeign,
            foreignDocumentNumber: foreignDocumentNumber ?? undefined,
            birthDate,
            gender,
          });
        } else if (request.action === "update" && targetId) {
          await tx.update(employeeChildren).set({
            lastName:       payload.lastName  ?? "",
            firstName:      payload.firstName ?? "",
            registrationNo: registrationNo,
            isForeign,
            foreignDocumentNumber,
            birthDate:      birthDate ?? null,
            gender:         gender    ?? null,
            updatedAt:      now,
          }).where(eq(employeeChildren.id, targetId));
        } else if (request.action === "delete" && targetId) {
          await tx.delete(employeeChildren).where(eq(employeeChildren.id, targetId));
        }
        break;
      }
    }

    // ── Mark request as approved ─────────────────────────────
    await tx
      .update(employeeChangeRequests)
      .set({
        status:     "approved",
        reviewedBy: session.user.id,
        reviewedAt: now,
        reviewNote: note?.trim() || null,
        updatedAt:  now,
      })
      .where(eq(employeeChangeRequests.id, id));

    return { ok: true as const };
  });

  if (!txResult.ok) return txResult;

  // Revalidate affected pages
  revalidatePath("/hr");
  revalidatePath("/hr");

  // Notify the employee (fire-and-forget, outside transaction)
  const [profileRow] = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId, organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, request.employeeId))
    .limit(1));

  if (profileRow) {
    revalidatePath(`/hr/${profileRow.userId}`);
    revalidatePath("/my-profile");
    const entityLabel = ENTITY_TYPE_LABELS[request.entityType] ?? request.entityType;
    void notify({
      organizationId: profileRow.organizationId,
      userId:         profileRow.userId,
      actorId:        session.user.id,
      type:           "change_request_approved",
      title:          "Таны өөрчлөлт батлагдлаа",
      body:           (actor) => `[${actor}] таны "${entityLabel}" мэдээлэл өөрчлөх хүсэлтийг баталлаа.`,
      link:           "/my-profile",
    });
  }
  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "change_request.approved",
    targetType: "change_request",
    targetId: id,
    summary: "Өөрчлөлтийн хүсэлт батлагдлаа",
    metadata: { entityType: request.entityType, action: request.action },
  });

  return { ok: true, data: undefined };
}

// ── HR: reject ─────────────────────────────────────────────────

export async function rejectChangeRequest(
  id:   string,
  note: string
): Promise<ActionResult> {
  const session = await requirePermission("hr:write");
  const orgId   = await getSessionOrgId();

  if (!idSchema.safeParse(id).success) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (!note?.trim()) return { ok: false, error: "Татгалзах шалтгааныг оруулна уу." };

  const [request] = await withOrg(orgId, (tx) => tx
    .select()
    .from(employeeChangeRequests)
    .where(eq(employeeChangeRequests.id, id))
    .limit(1));

  if (!request)                         return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (request.organizationId !== orgId) return { ok: false, error: "Зөвшөөрөлгүй." };
  if (request.status !== "pending")     return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const [owner] = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, request.employeeId))
    .limit(1));
  // Q-46(2): no reviewing your own request (the requester cancels instead)
  if (isOwnRequest(request, owner?.userId, session.user.id)) {
    return { ok: false, error: "Өөрийн хүсэлтийг өөрөө шийдвэрлэх боломжгүй. Өөр ХН-ийн ажилтан шийдвэрлэнэ." };
  }

  const now = new Date();

  const [rejected] = await withOrg(orgId, (tx) => tx
    .update(employeeChangeRequests)
    .set({
      status:     "rejected",
      reviewedBy: session.user.id,
      reviewedAt: now,
      reviewNote: note.trim(),
      updatedAt:  now,
    })
    .where(and(eq(employeeChangeRequests.id, id), eq(employeeChangeRequests.status, "pending")))
    .returning({ id: employeeChangeRequests.id }));
  if (!rejected) return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const [profileRow] = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId, organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, request.employeeId))
    .limit(1));

  if (profileRow) {
    const entityLabel = ENTITY_TYPE_LABELS[request.entityType] ?? request.entityType;
    void notify({
      organizationId: profileRow.organizationId,
      userId:         profileRow.userId,
      actorId:        session.user.id,
      type:           "change_request_rejected",
      title:          "Таны өөрчлөлт татгалзагдлаа",
      body:           (actor) => `[${actor}] таны "${entityLabel}" мэдээлэл өөрчлөх хүсэлтийг татгалзлаа. Шалтгаан: ${note.trim()}`,
      link:           "/my-profile",
    });
  }
  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "change_request.rejected",
    targetType: "change_request",
    targetId: id,
    summary: "Өөрчлөлтийн хүсэлт татгалзагдлаа",
    metadata: { entityType: request.entityType, action: request.action },
  });

  return { ok: true, data: undefined };
}

// ── Employee: cancel own pending request (Q-46(1)) ─────────────

export async function cancelChangeRequest(id: string): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Хүсэлт олдсонгүй." };
  const orgId = await getSessionOrgId();
  const [request] = await withOrg(orgId, (tx) => tx
    .select()
    .from(employeeChangeRequests)
    .where(eq(employeeChangeRequests.id, id))
    .limit(1));
  if (!request || request.requestedBy !== session.user.id) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (!canCancel(request, session.user.id)) return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const now = new Date();
  const [cancelled] = await withOrg(orgId, (tx) => tx
    .update(employeeChangeRequests)
    .set({ status: "cancelled", updatedAt: now })
    .where(and(
      eq(employeeChangeRequests.id, id),
      eq(employeeChangeRequests.requestedBy, session.user.id),
      eq(employeeChangeRequests.status, "pending"),
    ))
    .returning({ id: employeeChangeRequests.id }));
  if (!cancelled) return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  void writeAuditLog({
    organizationId: request.organizationId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "change_request.cancelled",
    targetType: "change_request",
    targetId: id,
    summary: "Өөрчлөлтийн хүсэлтийг гаргагч цуцаллаа",
    metadata: { entityType: request.entityType, action: request.action },
  });

  revalidatePath("/my-profile");
  revalidatePath("/hr");
  return { ok: true, data: undefined };
}
