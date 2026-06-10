"use server";

import { and, eq, desc, inArray, count } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  users,
  employeeProfiles,
  employeeChangeRequests,
  userRoles,
  roles,
  rolePermissions,
  permissions,
} from "@/db/schema";
import { requireSession, requirePermission, getSessionOrgId } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { contactAddressSchema } from "@/lib/validators/employee-change-requests";
import type { ActionResult } from "./types";

// ── Types ──────────────────────────────────────────────────────

export type ChangeRequestRow = {
  id: string;
  employeeId: string;
  payload: Record<string, string | null>;
  oldPayload: Record<string, string | null>;
  status: string;
  createdAt: Date;
  reviewNote: string | null;
  reviewedAt: Date | null;
  employeeName: string;
  requestedByName: string;
};

// ── Helpers ────────────────────────────────────────────────────

/** Find all active users with hr:write permission in the given org. */
async function getHrUserIds(orgId: string): Promise<string[]> {
  const rows = await db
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
    );
  return rows.map((r) => r.userId);
}

/** Find the own employee profile for the current session user. */
async function getOwnProfile(userId: string) {
  const [row] = await db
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
    .limit(1);
  return row ?? null;
}

// ── Employee: request a contact/address change ─────────────────

export async function requestProfileChange(
  data: unknown
): Promise<ActionResult> {
  const session = await requireSession();
  const userId = session.user.id;

  const profile = await getOwnProfile(userId);
  if (!profile) {
    return { ok: false, error: "Таны ажилтны бүртгэл олдсонгүй." };
  }

  const parsed = contactAddressSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна." };
  }

  const p = parsed.data;

  // Normalize empty strings → null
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

  // Abort early if nothing actually changed
  const hasChange = (Object.keys(payload) as (keyof typeof payload)[]).some(
    (k) => (payload[k] ?? null) !== (oldPayload[k] ?? null)
  );
  if (!hasChange) {
    return { ok: false, error: "Өөрчлөгдсөн мэдээлэл байхгүй байна." };
  }

  await db.transaction(async (tx) => {
    // Supersede previous pending requests for same employee+entity+action
    await tx
      .update(employeeChangeRequests)
      .set({ status: "superseded", updatedAt: new Date() })
      .where(
        and(
          eq(employeeChangeRequests.employeeId, profile.id),
          eq(employeeChangeRequests.entityType, "profile"),
          eq(employeeChangeRequests.action, "update"),
          eq(employeeChangeRequests.status, "pending"),
        )
      );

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

  // Notify HR users (fire-and-forget)
  const hrUserIds = await getHrUserIds(profile.organizationId);
  for (const hrUserId of hrUserIds) {
    void notify({
      organizationId: profile.organizationId,
      userId:         hrUserId,
      actorId:        userId,
      type:           "change_request_submitted",
      title:          "Мэдээлэл засах хүсэлт ирлээ",
      body:           "Ажилтан өөрийн холбоо/хаяг мэдээллийг өөрчлөх хүсэлт илгээлээ.",
      link:           "/hr/change-requests",
    });
  }

  return { ok: true, data: undefined };
}

// ── Employee: get own pending change requests ──────────────────

export async function getMyPendingChangeRequests(): Promise<{ id: string; createdAt: Date }[]> {
  const session = await requireSession();
  const profile = await getOwnProfile(session.user.id);
  if (!profile) return [];

  return db
    .select({ id: employeeChangeRequests.id, createdAt: employeeChangeRequests.createdAt })
    .from(employeeChangeRequests)
    .where(
      and(
        eq(employeeChangeRequests.employeeId, profile.id),
        eq(employeeChangeRequests.status, "pending"),
      )
    )
    .orderBy(desc(employeeChangeRequests.createdAt));
}

// ── HR: list pending change requests ──────────────────────────

export async function listPendingChangeRequests(): Promise<ChangeRequestRow[]> {
  await requirePermission("hr:write");
  const orgId = await getSessionOrgId();

  const empUser = alias(users, "emp_user");
  const reqUser = alias(users, "req_user");

  const rows = await db
    .select({
      id:          employeeChangeRequests.id,
      employeeId:  employeeChangeRequests.employeeId,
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
    .orderBy(desc(employeeChangeRequests.createdAt));

  return rows.map((r) => ({
    id:          r.id,
    employeeId:  r.employeeId,
    payload:     r.payload as Record<string, string | null>,
    oldPayload:  r.oldPayload as Record<string, string | null>,
    status:      r.status,
    createdAt:   r.createdAt,
    reviewNote:  r.reviewNote,
    reviewedAt:  r.reviewedAt,
    employeeName:    `${r.empLastName ?? ""} ${r.empFirstName ?? ""}`.trim(),
    requestedByName: `${r.reqLastName ?? ""} ${r.reqFirstName ?? ""}`.trim(),
  }));
}

// ── HR: get pending count (used by layout for badge) ──────────

export async function getPendingChangeRequestsCount(orgId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(employeeChangeRequests)
    .where(
      and(
        eq(employeeChangeRequests.organizationId, orgId),
        eq(employeeChangeRequests.status, "pending"),
      )
    );
  return row?.value ?? 0;
}

// ── HR: approve ────────────────────────────────────────────────

export async function approveChangeRequest(
  id: string,
  note?: string
): Promise<ActionResult> {
  const session = await requirePermission("hr:write");
  const orgId = await getSessionOrgId();

  const [request] = await db
    .select()
    .from(employeeChangeRequests)
    .where(eq(employeeChangeRequests.id, id))
    .limit(1);

  if (!request) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (request.organizationId !== orgId) return { ok: false, error: "Зөвшөөрөлгүй." };
  if (request.status !== "pending") return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const payload = request.payload as Record<string, string | null>;

  // Build the update patch — only include keys from payload
  const patch: Partial<typeof employeeProfiles.$inferInsert> = {
    updatedAt: new Date(),
  };
  if ("phone2" in payload)                   patch.phone2                   = payload.phone2;
  if ("emergencyContactName" in payload)     patch.emergencyContactName     = payload.emergencyContactName;
  if ("emergencyContactRelation" in payload) patch.emergencyContactRelation = payload.emergencyContactRelation;
  if ("emergencyContactPhone" in payload)    patch.emergencyContactPhone    = payload.emergencyContactPhone;
  if ("permanentAddress" in payload)         patch.permanentAddress         = payload.permanentAddress;
  if ("temporaryAddress" in payload)         patch.temporaryAddress         = payload.temporaryAddress;

  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(employeeProfiles)
      .set(patch)
      .where(eq(employeeProfiles.id, request.employeeId));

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
  });

  // Notify the employee
  const [profileRow] = await db
    .select({ userId: employeeProfiles.userId, organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, request.employeeId))
    .limit(1);

  if (profileRow) {
    void notify({
      organizationId: profileRow.organizationId,
      userId:         profileRow.userId,
      actorId:        session.user.id,
      type:           "change_request_approved",
      title:          "Таны өөрчлөлт батлагдлаа",
      body:           "Та холбоо/хаяг мэдээлэл өөрчлөх хүсэлт гаргасан бөгөөд батлагдлаа.",
      link:           "/my-profile",
    });
  }

  return { ok: true, data: undefined };
}

// ── HR: reject ─────────────────────────────────────────────────

export async function rejectChangeRequest(
  id: string,
  note: string
): Promise<ActionResult> {
  const session = await requirePermission("hr:write");
  const orgId = await getSessionOrgId();

  if (!note?.trim()) {
    return { ok: false, error: "Татгалзах шалтгааныг оруулна уу." };
  }

  const [request] = await db
    .select()
    .from(employeeChangeRequests)
    .where(eq(employeeChangeRequests.id, id))
    .limit(1);

  if (!request) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (request.organizationId !== orgId) return { ok: false, error: "Зөвшөөрөлгүй." };
  if (request.status !== "pending") return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const now = new Date();

  await db
    .update(employeeChangeRequests)
    .set({
      status:     "rejected",
      reviewedBy: session.user.id,
      reviewedAt: now,
      reviewNote: note.trim(),
      updatedAt:  now,
    })
    .where(eq(employeeChangeRequests.id, id));

  // Notify the employee
  const [profileRow] = await db
    .select({ userId: employeeProfiles.userId, organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, request.employeeId))
    .limit(1);

  if (profileRow) {
    void notify({
      organizationId: profileRow.organizationId,
      userId:         profileRow.userId,
      actorId:        session.user.id,
      type:           "change_request_rejected",
      title:          "Таны өөрчлөлт татгалзагдлаа",
      body:           `Таны холбоо/хаяг өөрчлөх хүсэлт татгалзагдлаа. Шалтгаан: ${note.trim()}`,
      link:           "/my-profile",
    });
  }

  return { ok: true, data: undefined };
}
