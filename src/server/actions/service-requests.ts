"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  serviceRequests,
  serviceRequestAttachments,
} from "@/db/schema/service-requests";
import { users, userOrgUnits } from "@/db/schema/users";
import { orgUnits, positions } from "@/db/schema/organizations";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import {
  requireSession,
  requirePermission,
  getSessionOrgId,
  getMyPermissions,
  AuthError,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { activeProfileFilter } from "@/lib/leave-guard";
import { formatShortName } from "@/lib/utils/format-short-name";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  createRequestSchema,
  completeRequestSchema,
  rejectRequestSchema,
  reassignRequestSchema,
} from "@/lib/validators/service-requests";
import { eq, and, or, ne, desc, count, sql, inArray, isNull } from "drizzle-orm";
import { getActingFor, notifyWithDelegates } from "@/lib/delegation";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  checkCompleteRequest,
  checkRejectRequest,
  checkAcceptRequest,
  canManageRequests,
  checkReassignRequest,
  canActAsAssignee,
} from "@/lib/requests/rules";
import { privateStorage, parseOwnedUploadUrl, sanitizeDisplayName, UPLOAD_PRESETS } from "@/lib/storage";
import { parseUbDay } from "@/lib/utils/tz";
import { expectTransitioned, staleAsResult } from "@/lib/state-guard";
import { resolveScope, usersInUnits } from "@/server/queries/scope";
import { requireModule } from "@/lib/modules/state";

/** REQ-005: нэг хүсэлтийн хавсралтын дээд тоо */
const MAX_REQUEST_ATTACHMENTS = 10;

// ── Public types ──────────────────────────────────────────────

export type RequestListItem = {
  id:                 string;
  title:              string;
  priority:           string;
  status:             string;
  requesterId:        string;
  requesterLastName:  string;
  requesterFirstName: string;
  requesterAvatar:    string | null;
  assigneeId:         string;
  assigneeLastName:   string;
  assigneeFirstName:  string;
  assigneeAvatar:     string | null;
  createdAt:          Date;
  completedAt:        Date | null;
  rejectedAt:         Date | null;
  /** RM-04 («Надад ирсэн»): set when the row is there because the viewer substitutes its assignee. */
  substituteFor?: string | null;
};

export type RequestAttachment = {
  id:       string;
  fileUrl:  string;
  fileName: string;
  fileType: string;
  fileSize: string;
};

export type RequestDetail = {
  id:              string;
  organizationId:  string;
  requesterId:     string;
  assigneeId:      string;
  title:           string;
  body:            string;
  priority:        string;
  status:          string;
  readAt:          Date | null;
  completionNote:  string | null;
  completedAt:     Date | null;
  rejectionReason: string | null;
  rejectedAt:      Date | null;
  createdAt:       Date;
  updatedAt:       Date;
  requesterLastName:  string;
  requesterFirstName: string;
  requesterAvatar:    string | null;
  assigneeLastName:   string;
  assigneeFirstName:  string;
  assigneeAvatar:     string | null;
  attachments:     RequestAttachment[];
  /** Q-28: the viewer holds request:manage (sees it as an overseer, may reassign). */
  viewerCanManage: boolean;
  /** RM-04: the viewer is the assignee's active substitute (may accept / complete / reject for them). */
  viewerIsSubstitute: boolean;
};

export type OrgUserOption = {
  id:             string;
  lastName:       string;
  firstName:      string;
  avatarUrl:      string | null;
  unitId:         string | null;
  unitName:       string | null;
  unitOrderIndex: number | null;
};

/**
 * REQ-004: the assignee must be an active employee of this organization, not on leave/archived.
 * Returns a specific reason instead of a generic "not found".
 */
async function checkAssignee(
  assigneeId: string,
  orgId: string,
): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const [u] = await withOrg(orgId, (tx) => tx
    .select({
      lastName: users.lastName, firstName: users.firstName, isActive: users.isActive,
      profileStatus: employeeProfiles.profileStatus,
    })
    .from(users)
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(and(eq(users.id, assigneeId), eq(users.organizationId, orgId)))
    .limit(1));
  if (!u) return { ok: false, error: "Хүлээн авагч олдсонгүй." };
  if (!u.isActive) return { ok: false, error: "Хүлээн авагчийн эрх идэвхгүй байна. Өөр хүн сонгоно уу." };
  if (u.profileStatus && u.profileStatus !== "active") {
    return { ok: false, error: "Хүлээн авагч чөлөөтэй эсвэл ажлаас гарсан байна. Өөр хүн сонгоно уу." };
  }
  return { ok: true, name: formatShortName(u.lastName, u.firstName) };
}

// ── createRequest ─────────────────────────────────────────────

export async function createRequest(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = createRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { title, body, assigneeId, priority, attachments: rawAttachments = [] } = parsed.data;

    // REQ-005: хавсралт нь энэ байгууллагын `service-requests/{orgId}/attachments/`-д хуулагдсан,
    // оршин буй файл байх; төрөл/хэмжээг серверт файлаас тодорхойлно (клиентийн мета-д итгэхгүй).
    if (rawAttachments.length > MAX_REQUEST_ATTACHMENTS) {
      return { ok: false, error: `Хамгийн ихдээ ${MAX_REQUEST_ATTACHMENTS} файл хавсаргана.` };
    }
    const attachments: { fileUrl: string; fileName: string; fileType: string; fileSize: string }[] = [];
    const seenUrls = new Set<string>();
    for (const a of rawAttachments) {
      const owned = parseOwnedUploadUrl(a.fileUrl, {
        module: "service-requests", orgId, sub: "attachments",
        allowedTypes: UPLOAD_PRESETS.serviceRequestAttachment,
      });
      const st = owned ? await privateStorage.stat(owned.key) : null;
      if (!owned || !st || seenUrls.has(a.fileUrl)) {
        return { ok: false, error: "Хавсралт файл буруу байна. Файлаа дахин хуулна уу." };
      }
      seenUrls.add(a.fileUrl);
      attachments.push({
        fileUrl:  a.fileUrl,
        fileName: sanitizeDisplayName(a.fileName),
        fileType: owned.mime,
        fileSize: String(st.size),
      });
    }

    if (assigneeId === session.user.id) {
      return { ok: false, error: "Өөртөө хүсэлт илгээх боломжгүй.", fieldErrors: { assigneeId: "Өөртөө хүсэлт илгээх боломжгүй." } };
    }

    // Verify assignee belongs to same org and is active (REQ-004: specific reason)
    const assigneeCheck = await checkAssignee(assigneeId, orgId);
    if (!assigneeCheck.ok) {
      return { ok: false, error: assigneeCheck.error, fieldErrors: { assigneeId: assigneeCheck.error } };
    }

    const [requesterRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    let requestId: string;
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(serviceRequests)
        .values({
          organizationId:  orgId,
          requesterId:     session.user.id,
          assigneeId,
          title,
          body,
          priority,
          status:          "new",
        })
        .returning({ id: serviceRequests.id });

      requestId = inserted.id;

      if (attachments.length > 0) {
        await tx.insert(serviceRequestAttachments).values(
          attachments.map((a) => ({
            requestId:      inserted.id,
            organizationId: orgId,
            fileUrl:        a.fileUrl,
            fileName:       a.fileName,
            fileType:       a.fileType,
            fileSize:       a.fileSize,
          })),
        );
      }
    });

    const actorName = requesterRow
      ? formatShortName(requesterRow.lastName, requesterRow.firstName)
      : "Хэрэглэгч";

    void notifyWithDelegates({ // RM-04: the assignee's substitute sees it too
      organizationId: orgId,
      userId:         assigneeId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Шинэ үйлчилгээний хүсэлт",
      body:           `${actorName} таньд "${title}" хүсэлт илгээлээ.`,
      link:           `/requests/${requestId!}`,
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "service_request.created",
      targetType:     "service_request",
      targetId:       requestId!,
      targetLabel:    title,
      summary:        `"${title}" үйлчилгээний хүсэлт үүсгэлээ.`,
    });

    revalidatePath("/requests");
    return { ok: true, data: { id: requestId! } };
  } catch {
    return { ok: false, error: "Хүсэлт үүсгэхэд алдаа гарлаа." };
  }
}

// ── getMyRequests ─────────────────────────────────────────────

export async function getMyRequests(): Promise<ActionResult<RequestListItem[]>> {
  try {
    await requireModule("requests");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();

    const requester = alias(users, "requester");
    const assignee  = alias(users, "assignee");

    const rows = await db
      .select({
        id:                 serviceRequests.id,
        title:              serviceRequests.title,
        priority:           serviceRequests.priority,
        status:             serviceRequests.status,
        requesterId:        serviceRequests.requesterId,
        requesterLastName:  requester.lastName,
        requesterFirstName: requester.firstName,
        requesterAvatar:    requester.avatarUrl,
        assigneeId:         serviceRequests.assigneeId,
        assigneeLastName:   assignee.lastName,
        assigneeFirstName:  assignee.firstName,
        assigneeAvatar:     assignee.avatarUrl,
        createdAt:          serviceRequests.createdAt,
        completedAt:        serviceRequests.completedAt,
        rejectedAt:         serviceRequests.rejectedAt,
      })
      .from(serviceRequests)
      .innerJoin(requester, eq(requester.id, serviceRequests.requesterId))
      .innerJoin(assignee,  eq(assignee.id,  serviceRequests.assigneeId))
      .where(and(
        eq(serviceRequests.organizationId, orgId),
        eq(serviceRequests.requesterId,    session.user.id),
      ))
      .orderBy(desc(serviceRequests.createdAt));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Хүсэлтүүдийг уншихад алдаа гарлаа." };
  }
}

// ── getAssignedRequests ───────────────────────────────────────

export async function getAssignedRequests(): Promise<ActionResult<RequestListItem[]>> {
  try {
    await requireModule("requests");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const actingFor = await getActingFor(session.user.id);

    const requester = alias(users, "requester");
    const assignee  = alias(users, "assignee");

    const rows = await db
      .select({
        id:                 serviceRequests.id,
        title:              serviceRequests.title,
        priority:           serviceRequests.priority,
        status:             serviceRequests.status,
        requesterId:        serviceRequests.requesterId,
        requesterLastName:  requester.lastName,
        requesterFirstName: requester.firstName,
        requesterAvatar:    requester.avatarUrl,
        assigneeId:         serviceRequests.assigneeId,
        assigneeLastName:   assignee.lastName,
        assigneeFirstName:  assignee.firstName,
        assigneeAvatar:     assignee.avatarUrl,
        createdAt:          serviceRequests.createdAt,
        completedAt:        serviceRequests.completedAt,
        rejectedAt:         serviceRequests.rejectedAt,
      })
      .from(serviceRequests)
      .innerJoin(requester, eq(requester.id, serviceRequests.requesterId))
      .innerJoin(assignee,  eq(assignee.id,  serviceRequests.assigneeId))
      .where(and(
        eq(serviceRequests.organizationId, orgId),
        // RM-04: plus requests of the people the viewer substitutes today (not the viewer's own requests)
        actingFor.length > 0
          ? or(
              eq(serviceRequests.assigneeId, session.user.id),
              and(inArray(serviceRequests.assigneeId, actingFor), ne(serviceRequests.requesterId, session.user.id)),
            )
          : eq(serviceRequests.assigneeId, session.user.id),
      ))
      .orderBy(
        // New (unread) first, then by createdAt desc
        sql`CASE WHEN ${serviceRequests.status} = 'new' THEN 0 ELSE 1 END`,
        desc(serviceRequests.createdAt),
      );

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        substituteFor: r.assigneeId !== session.user.id ? formatShortName(r.assigneeLastName, r.assigneeFirstName) : null,
      })),
    };
  } catch {
    return { ok: false, error: "Хүсэлтүүдийг уншихад алдаа гарлаа." };
  }
}

// ── getUnreadRequestCount ─────────────────────────────────────

export async function getUnreadRequestCount(): Promise<number> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const [row]   = await db
      .select({ value: count() })
      .from(serviceRequests)
      .where(and(
        eq(serviceRequests.organizationId, orgId),
        eq(serviceRequests.assigneeId,     session.user.id),
        eq(serviceRequests.status,         "new"),
      ));
    return row?.value ?? 0;
  } catch {
    return 0;
  }
}

// ── getRequestById ────────────────────────────────────────────
// Read-only (REQ-003): no status change or read_at write during render — see markRequestRead / acceptRequest.

export async function getRequestById(
  id: string,
): Promise<ActionResult<RequestDetail>> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const requester = alias(users, "requester");
    const assignee  = alias(users, "assignee");

    const [row] = await db
      .select({
        id:              serviceRequests.id,
        organizationId:  serviceRequests.organizationId,
        requesterId:     serviceRequests.requesterId,
        assigneeId:      serviceRequests.assigneeId,
        title:           serviceRequests.title,
        body:            serviceRequests.body,
        priority:        serviceRequests.priority,
        status:          serviceRequests.status,
        readAt:          serviceRequests.readAt,
        completionNote:  serviceRequests.completionNote,
        completedAt:     serviceRequests.completedAt,
        rejectionReason: serviceRequests.rejectionReason,
        rejectedAt:      serviceRequests.rejectedAt,
        createdAt:       serviceRequests.createdAt,
        updatedAt:       serviceRequests.updatedAt,
        requesterLastName:  requester.lastName,
        requesterFirstName: requester.firstName,
        requesterAvatar:    requester.avatarUrl,
        assigneeLastName:   assignee.lastName,
        assigneeFirstName:  assignee.firstName,
        assigneeAvatar:     assignee.avatarUrl,
      })
      .from(serviceRequests)
      .innerJoin(requester, eq(requester.id, serviceRequests.requesterId))
      .innerJoin(assignee,  eq(assignee.id,  serviceRequests.assigneeId))
      .where(and(
        eq(serviceRequests.id,             id),
        eq(serviceRequests.organizationId, orgId),
      ))
      .limit(1);

    if (!row) return { ok: false, error: "Хүсэлт олдсонгүй." };

    const isRequester = row.requesterId === session.user.id;
    const isAssignee  = row.assigneeId  === session.user.id;
    // RM-04: the assignee's active substitute (never on their own request)
    const viewerIsSubstitute = !isAssignee && canActAsAssignee(session.user.id, row, await getActingFor(session.user.id));
    const viewerCanManage = canManageRequests(await getMyPermissions()); // Q-28
    if (!isRequester && !isAssignee && !viewerIsSubstitute && !viewerCanManage) {
      return { ok: false, error: "Хандах эрхгүй." };
    }

    const attachments = await db
      .select({
        id:       serviceRequestAttachments.id,
        fileUrl:  serviceRequestAttachments.fileUrl,
        fileName: serviceRequestAttachments.fileName,
        fileType: serviceRequestAttachments.fileType,
        fileSize: serviceRequestAttachments.fileSize,
      })
      .from(serviceRequestAttachments)
      .where(and(
        eq(serviceRequestAttachments.requestId,      id),
        eq(serviceRequestAttachments.organizationId, orgId),
      ));

    return {
      ok:   true,
      data: { ...row, attachments, viewerCanManage, viewerIsSubstitute },
    };
  } catch {
    return { ok: false, error: "Хүсэлт уншихад алдаа гарлаа." };
  }
}

// ── markRequestRead ───────────────────────────────────────────
// Q-47 / REQ-003: opening a request records read_at only — from the client after render,
// never inside the GET render (prefetch / bots must not mark it read or change its status).

export async function markRequestRead(id: string): Promise<ActionResult> {
  try {
    if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Хүсэлт олдсонгүй." };
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const marked = await db
      .update(serviceRequests)
      .set({ readAt: new Date() })
      .where(and(
        eq(serviceRequests.id, id),
        eq(serviceRequests.organizationId, orgId),
        eq(serviceRequests.assigneeId, session.user.id),
        isNull(serviceRequests.readAt),
      ))
      .returning({ id: serviceRequests.id });
    if (marked.length > 0) revalidatePath("/requests");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Алдаа гарлаа." };
  }
}

// ── acceptRequest ─────────────────────────────────────────────
// Q-47: the assignee's "Хүлээн авлаа" button — new → in_progress, requester is notified.

export async function acceptRequest(id: string): Promise<ActionResult> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const [row] = await db
      .select({
        id: serviceRequests.id, title: serviceRequests.title, assigneeId: serviceRequests.assigneeId,
        requesterId: serviceRequests.requesterId, status: serviceRequests.status, readAt: serviceRequests.readAt,
      })
      .from(serviceRequests)
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.organizationId, orgId)))
      .limit(1);
    if (!row) return { ok: false, error: "Хүсэлт олдсонгүй." };
    const actingFor = await getActingFor(session.user.id);
    const acceptError = checkAcceptRequest(session.user.id, row, actingFor);
    if (acceptError) return { ok: false, error: acceptError };
    const onBehalfOf = row.assigneeId !== session.user.id ? row.assigneeId : null; // RM-04

    const now = new Date();
    const accepted = await staleAsResult(async () => expectTransitioned(await db
      .update(serviceRequests)
      .set({ status: "in_progress", readAt: row.readAt ?? now, updatedAt: now })
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.status, "new"), eq(serviceRequests.assigneeId, row.assigneeId)))
      .returning({ id: serviceRequests.id })));
    if (!accepted.ok) return accepted;

    void notify({
      organizationId: orgId,
      userId:         row.requesterId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Хүсэлт хүлээн авлаа",
      body:           (actor) => `${actor} таны "${row.title}" хүсэлтийг хүлээн авлаа.`,
      link:           `/requests/${id}`,
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "service_request.accepted",
      targetType:     "service_request",
      targetId:       id,
      targetLabel:    row.title,
      summary:        `"${row.title}" хүсэлтийг хүлээн авлаа.`,
      metadata:       onBehalfOf ? { onBehalfOf } : undefined,
    });
    if (onBehalfOf) notifyAssigneeOfSubstitute(orgId, onBehalfOf, session.user.id, id, row.title, "хүлээн авлаа");

    revalidatePath("/requests");
    revalidatePath(`/requests/${id}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хүсэлт хүлээн авахад алдаа гарлаа." };
  }
}

// ── reassignRequest ───────────────────────────────────────────
// Q-28 / REQ-004: request:manage moves an open request to another active employee (audited).
// The new assignee starts from "new" (unread) and must accept it.

export async function reassignRequest(id: string, raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("request:manage");
    const orgId   = await getSessionOrgId();

    const parsed = reassignRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { assigneeId, reason } = parsed.data;

    const [row] = await db
      .select({
        id: serviceRequests.id, title: serviceRequests.title, assigneeId: serviceRequests.assigneeId,
        requesterId: serviceRequests.requesterId, status: serviceRequests.status, updatedAt: serviceRequests.updatedAt,
      })
      .from(serviceRequests)
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.organizationId, orgId)))
      .limit(1);
    if (!row) return { ok: false, error: "Хүсэлт олдсонгүй." };
    const reassignError = checkReassignRequest(row, assigneeId);
    if (reassignError) return { ok: false, error: reassignError, fieldErrors: { assigneeId: reassignError } };

    const assigneeCheck = await checkAssignee(assigneeId, orgId);
    if (!assigneeCheck.ok) return { ok: false, error: assigneeCheck.error, fieldErrors: { assigneeId: assigneeCheck.error } };

    const now = new Date();
    const moved = await staleAsResult(async () => expectTransitioned(await db
      .update(serviceRequests)
      .set({ assigneeId, status: "new", readAt: null, updatedAt: now })
      .where(and(
        eq(serviceRequests.id, id),
        eq(serviceRequests.assigneeId, row.assigneeId),
        eq(serviceRequests.status, row.status),
      ))
      .returning({ id: serviceRequests.id })));
    if (!moved.ok) return moved;

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "service_request.reassigned",
      targetType:     "service_request",
      targetId:       id,
      targetLabel:    row.title,
      summary:        `"${row.title}" хүсэлтийн хүлээн авагчийг ${assigneeCheck.name} болгож солилоо.`,
      metadata:       { fromAssigneeId: row.assigneeId, toAssigneeId: assigneeId, previousStatus: row.status, reason },
    });
    void notifyWithDelegates({ // RM-04
      organizationId: orgId,
      userId:         assigneeId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Танд хүсэлт шилжүүлэгдлээ",
      body:           (actor) => `${actor} "${row.title}" хүсэлтийг танд шилжүүллээ.`,
      link:           `/requests/${id}`,
    });
    void notify({
      organizationId: orgId,
      userId:         row.assigneeId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Хүсэлт өөр хүнд шилжлээ",
      body:           (actor) => `${actor} "${row.title}" хүсэлтийг ${assigneeCheck.name}-д шилжүүллээ.`,
      link:           "/requests",
    });
    void notify({
      organizationId: orgId,
      userId:         row.requesterId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Хүсэлтийн хүлээн авагч солигдлоо",
      body:           (actor) => `${actor} таны "${row.title}" хүсэлтийг ${assigneeCheck.name}-д шилжүүллээ.`,
      link:           `/requests/${id}`,
    });

    revalidatePath("/requests");
    revalidatePath(`/requests/${id}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Хүсэлт шилжүүлэхэд алдаа гарлаа." };
  }
}

// ── getAllRequests ────────────────────────────────────────────
// Q-28: request:manage sees every request of the organization (others: requester/assignee only).

export async function getAllRequests(): Promise<ActionResult<RequestListItem[]>> {
  try {
    await requirePermission("request:manage");
    const orgId = await getSessionOrgId();

    const requester = alias(users, "requester");
    const assignee  = alias(users, "assignee");

    const rows = await db
      .select({
        id:                 serviceRequests.id,
        title:              serviceRequests.title,
        priority:           serviceRequests.priority,
        status:             serviceRequests.status,
        requesterId:        serviceRequests.requesterId,
        requesterLastName:  requester.lastName,
        requesterFirstName: requester.firstName,
        requesterAvatar:    requester.avatarUrl,
        assigneeId:         serviceRequests.assigneeId,
        assigneeLastName:   assignee.lastName,
        assigneeFirstName:  assignee.firstName,
        assigneeAvatar:     assignee.avatarUrl,
        createdAt:          serviceRequests.createdAt,
        completedAt:        serviceRequests.completedAt,
        rejectedAt:         serviceRequests.rejectedAt,
      })
      .from(serviceRequests)
      .innerJoin(requester, eq(requester.id, serviceRequests.requesterId))
      .innerJoin(assignee,  eq(assignee.id,  serviceRequests.assigneeId))
      .where(eq(serviceRequests.organizationId, orgId))
      .orderBy(desc(serviceRequests.createdAt));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Хүсэлтүүдийг уншихад алдаа гарлаа." };
  }
}

// ── completeRequest ───────────────────────────────────────────

export async function completeRequest(
  id: string,
  raw: unknown,
): Promise<ActionResult> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = completeRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Гүйцэтгэлийн тэмдэглэл оруулна уу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { completionNote } = parsed.data;

    const [row] = await db
      .select({
        id:          serviceRequests.id,
        title:       serviceRequests.title,
        assigneeId:  serviceRequests.assigneeId,
        requesterId: serviceRequests.requesterId,
        status:      serviceRequests.status,
      })
      .from(serviceRequests)
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.organizationId, orgId)))
      .limit(1);

    if (!row) return { ok: false, error: "Хүсэлт олдсонгүй." };
    const actingFor = await getActingFor(session.user.id);
    const completeError = checkCompleteRequest(session.user.id, row, actingFor);
    if (completeError) return { ok: false, error: completeError };
    const onBehalfOf = row.assigneeId !== session.user.id ? row.assigneeId : null; // RM-04

    const now = new Date();
    // REQ-001: change only the state that was checked
    const done = await staleAsResult(async () => expectTransitioned(await db
      .update(serviceRequests)
      .set({ status: "completed", completionNote, completedAt: now, updatedAt: now })
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.status, row.status), eq(serviceRequests.assigneeId, row.assigneeId)))
      .returning({ id: serviceRequests.id })));
    if (!done.ok) return done;

    const [actorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    const actorName = actorRow ? formatShortName(actorRow.lastName, actorRow.firstName) : "Хэрэглэгч";

    void notify({
      organizationId: orgId,
      userId:         row.requesterId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Хүсэлт гүйцэтгэгдлээ",
      body:           `${actorName} таны "${row.title}" хүсэлтийг гүйцэтгэлээ.`,
      link:           `/requests/${id}`,
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "service_request.completed",
      targetType:     "service_request",
      targetId:       id,
      targetLabel:    row.title,
      summary:        `"${row.title}" хүсэлтийг гүйцэтгэлээ.`,
      metadata:       onBehalfOf ? { onBehalfOf } : undefined,
    });
    if (onBehalfOf) notifyAssigneeOfSubstitute(orgId, onBehalfOf, session.user.id, id, row.title, "гүйцэтгэлээ");

    revalidatePath("/requests");
    revalidatePath(`/requests/${id}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хүсэлт гүйцэтгэхэд алдаа гарлаа." };
  }
}

// ── rejectRequest ─────────────────────────────────────────────

export async function rejectRequest(
  id: string,
  raw: unknown,
): Promise<ActionResult> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = rejectRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Татгалзах шалтгаан оруулна уу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { rejectionReason } = parsed.data;

    const [row] = await db
      .select({
        id:          serviceRequests.id,
        title:       serviceRequests.title,
        assigneeId:  serviceRequests.assigneeId,
        requesterId: serviceRequests.requesterId,
        status:      serviceRequests.status,
      })
      .from(serviceRequests)
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.organizationId, orgId)))
      .limit(1);

    if (!row) return { ok: false, error: "Хүсэлт олдсонгүй." };
    const actingFor = await getActingFor(session.user.id);
    const rejectError = checkRejectRequest(session.user.id, row, actingFor);
    if (rejectError) return { ok: false, error: rejectError };
    const onBehalfOf = row.assigneeId !== session.user.id ? row.assigneeId : null; // RM-04

    const now = new Date();
    const rejected = await staleAsResult(async () => expectTransitioned(await db
      .update(serviceRequests)
      .set({ status: "rejected", rejectionReason, rejectedAt: now, updatedAt: now })
      .where(and(eq(serviceRequests.id, id), eq(serviceRequests.status, row.status), eq(serviceRequests.assigneeId, row.assigneeId)))
      .returning({ id: serviceRequests.id })));
    if (!rejected.ok) return rejected;

    const [actorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    const actorName = actorRow ? formatShortName(actorRow.lastName, actorRow.firstName) : "Хэрэглэгч";

    void notify({
      organizationId: orgId,
      userId:         row.requesterId,
      actorId:        session.user.id,
      type:           "service_request",
      title:          "Хүсэлт татгалзагдлаа",
      body:           `${actorName} таны "${row.title}" хүсэлтийг татгалзлаа.`,
      link:           `/requests/${id}`,
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "service_request.rejected",
      targetType:     "service_request",
      targetId:       id,
      targetLabel:    row.title,
      summary:        `"${row.title}" хүсэлтийг татгалзлаа.`,
      metadata:       onBehalfOf ? { onBehalfOf } : undefined,
    });
    if (onBehalfOf) notifyAssigneeOfSubstitute(orgId, onBehalfOf, session.user.id, id, row.title, "татгалзлаа");

    revalidatePath("/requests");
    revalidatePath(`/requests/${id}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хүсэлт татгалзахад алдаа гарлаа." };
  }
}

/** RM-04: the assignee learns what their substitute did for them. */
function notifyAssigneeOfSubstitute(orgId: string, assigneeId: string, actorId: string, requestId: string, title: string, verb: string) {
  void notify({
    organizationId: orgId,
    userId:         assigneeId,
    actorId,
    type:           "service_request",
    title:          "Орлогч таны хүсэлтэд үйлдэл хийлээ",
    body:           (actor) => `${actor} (таныг орлон) "${title}" хүсэлтийг ${verb}.`,
    link:           `/requests/${requestId}`,
  });
}

// ── getRequestReport ──────────────────────────────────────────
// 3-level scoped report:
//   request:report / * → org-wide
//   request:report:unit → own units (every membership) + descendants
//   any session  → self (own assignee stats)

export type RequestReportMetrics = {
  totalReceivedCount: number;  // created_at in range
  completedCount:     number;  // completed_at in range (action-based, ГОЛ)
  inProgressCount:    number;  // cohort pending (created_at in range, still active)
  rejectedCount:      number;  // rejected_at in range (action-based)
  avgCompletionMs:    number | null;
};

export type RequestReportAssigneeRow = {
  assigneeId:      string;
  lastName:        string;
  firstName:       string;
  receivedCount:   number;   // created_at cohort
  completedCount:  number;   // completed_at action-based (ГОЛ)
  rejectedCount:   number;   // rejected_at action-based
  inProgressCount: number;   // cohort pending
  completionRate:  number | null; // cohort: completed_cohort / (received - rejected_cohort)
  avgCompletionMs: number | null;
};

export type RequestReportMonthRow = {
  month:           string;
  receivedCount:   number;  // created_at month
  completedCount:  number;  // completed_at month (action-based)
  rejectedCount:   number;  // rejected_at month (action-based)
};

export type RequestReportPriorityRow = {
  priority:  string;
  count:     number;
};

export type RequestReportData = {
  scope:      "org" | "unit" | "self";
  metrics:    RequestReportMetrics;
  byAssignee: RequestReportAssigneeRow[];
  byMonth:    RequestReportMonthRow[];
  byPriority: RequestReportPriorityRow[];
};

function emptyReport(scope: "org" | "unit" | "self"): RequestReportData {
  return {
    scope,
    metrics:    { totalReceivedCount: 0, completedCount: 0, inProgressCount: 0, rejectedCount: 0, avgCompletionMs: null },
    byAssignee: [],
    byMonth:    [],
    byPriority: [],
  };
}

export async function getRequestReport(filters?: {
  startDate?: string;
  endDate?:   string;
}): Promise<ActionResult<RequestReportData>> {
  try {
    await requireModule("requests");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    // ── 3-level scope (D-28: request:report keys; Q-31: any membership) ──
    const resolved = await resolveScope({ org: ["request:report"], unit: ["request:report:unit"] });

    let scope: "org" | "unit" | "self" = "self";
    let assigneeCond: ReturnType<typeof eq> | ReturnType<typeof inArray> | undefined;

    if (resolved.kind === "org") {
      scope = "org";
      // assigneeCond = undefined → no filter on assignee
    } else if (resolved.kind === "unit") {
      scope = "unit";
      const unitUserIds = await usersInUnits(orgId, resolved.unitIds);
      if (unitUserIds.length === 0) return { ok: true, data: emptyReport("unit") };
      assigneeCond = inArray(serviceRequests.assigneeId, unitUserIds);
    } else {
      scope = "self";
      assigneeCond = eq(serviceRequests.assigneeId, userId);
    }

    // ── Base filter: org + optional assignee scope ─────────────
    const baseNoDate = and(eq(serviceRequests.organizationId, orgId), assigneeCond);

    // REQ-006: dates are UB calendar days (the DB session runs in Asia/Ulaanbaatar, Q-50)
    const sd = filters?.startDate || undefined;
    const ed = filters?.endDate || undefined;
    if ((sd && !parseUbDay(sd)) || (ed && !parseUbDay(ed))) {
      return { ok: false, error: "Огнооны формат буруу байна." };
    }
    if (sd && ed && sd > ed) {
      return { ok: false, error: "Эхлэх огноо дуусах огнооноос хойш байна." };
    }
    // Sentinel defaults so FILTER clauses always have a valid date (NULL::date <= date is NULL → excluded)
    const SD = sd ?? "0001-01-01";
    const ED = ed ?? "9999-12-31";

    // date conditions per timestamp column
    const crtConds = [
      sd ? sql`${serviceRequests.createdAt}::date  >= ${sd}::date` : undefined,
      ed ? sql`${serviceRequests.createdAt}::date  <= ${ed}::date` : undefined,
    ].filter(Boolean);

    const cmpConds = [
      sd ? sql`${serviceRequests.completedAt}::date >= ${sd}::date` : undefined,
      ed ? sql`${serviceRequests.completedAt}::date <= ${ed}::date` : undefined,
    ].filter(Boolean);

    const rjConds = [
      sd ? sql`${serviceRequests.rejectedAt}::date >= ${sd}::date` : undefined,
      ed ? sql`${serviceRequests.rejectedAt}::date <= ${ed}::date` : undefined,
    ].filter(Boolean);

    const baseCreated   = and(baseNoDate, ...crtConds);
    const baseCompleted = and(baseNoDate, eq(serviceRequests.status, "completed"), ...cmpConds);
    const baseRejected  = and(baseNoDate, eq(serviceRequests.status, "rejected"),  ...rjConds);

    const assigneeAlias = alias(users, "assignee");

    // ── Parallel queries ───────────────────────────────────────
    const [
      metricsRow,
      assigneeRows,
      receivedByMonth,
      completedByMonth,
      rejectedByMonth,
      priorityRows,
    ] = await Promise.all([
      // 1. Metrics (mixed timestamp FILTER)
      db
        .select({
          totalReceived:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.createdAt}::date  >= ${SD}::date AND ${serviceRequests.createdAt}::date  <= ${ED}::date)::int`,
          completedAction: sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date >= ${SD}::date AND ${serviceRequests.completedAt}::date <= ${ED}::date)::int`,
          rejectedAction:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.rejectedAt}::date  >= ${SD}::date AND ${serviceRequests.rejectedAt}::date  <= ${ED}::date)::int`,
          pendingCohort:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} IN ('new', 'in_progress') AND ${serviceRequests.createdAt}::date >= ${SD}::date AND ${serviceRequests.createdAt}::date <= ${ED}::date)::int`,
          avgMs:           sql<number | null>`AVG(EXTRACT(EPOCH FROM (${serviceRequests.completedAt} - ${serviceRequests.createdAt})) * 1000) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date >= ${SD}::date AND ${serviceRequests.completedAt}::date <= ${ED}::date)`,
        })
        .from(serviceRequests)
        .where(baseNoDate)
        .then((r) => r[0]),

      // 2. Per-assignee breakdown
      db
        .select({
          assigneeId:      serviceRequests.assigneeId,
          lastName:        assigneeAlias.lastName,
          firstName:       assigneeAlias.firstName,
          // cohort (created_at)
          receivedCohort:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.createdAt}::date  >= ${SD}::date AND ${serviceRequests.createdAt}::date  <= ${ED}::date)::int`,
          completedCohort: sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.createdAt}::date  >= ${SD}::date AND ${serviceRequests.createdAt}::date  <= ${ED}::date)::int`,
          rejectedCohort:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.createdAt}::date  >= ${SD}::date AND ${serviceRequests.createdAt}::date  <= ${ED}::date)::int`,
          pendingCohort:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} IN ('new', 'in_progress') AND ${serviceRequests.createdAt}::date >= ${SD}::date AND ${serviceRequests.createdAt}::date <= ${ED}::date)::int`,
          // action-based (actual work done)
          completedAction: sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date >= ${SD}::date AND ${serviceRequests.completedAt}::date <= ${ED}::date)::int`,
          rejectedAction:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.rejectedAt}::date  >= ${SD}::date AND ${serviceRequests.rejectedAt}::date  <= ${ED}::date)::int`,
          avgMs:           sql<number | null>`AVG(EXTRACT(EPOCH FROM (${serviceRequests.completedAt} - ${serviceRequests.createdAt})) * 1000) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date >= ${SD}::date AND ${serviceRequests.completedAt}::date <= ${ED}::date)`,
        })
        .from(serviceRequests)
        .innerJoin(assigneeAlias, eq(assigneeAlias.id, serviceRequests.assigneeId))
        .where(baseNoDate)
        .groupBy(serviceRequests.assigneeId, assigneeAlias.lastName, assigneeAlias.firstName)
        .orderBy(sql`COUNT(*) FILTER (WHERE ${serviceRequests.completedAt}::date >= ${SD}::date AND ${serviceRequests.completedAt}::date <= ${ED}::date) DESC NULLS LAST`),

      // 3. Received by created_at month (action-based monthly trend)
      db
        .select({
          month: sql<string>`TO_CHAR(${serviceRequests.createdAt}, 'YYYY-MM')`,
          cnt:   sql<number>`COUNT(*)::int`,
        })
        .from(serviceRequests)
        .where(baseCreated)
        .groupBy(sql`TO_CHAR(${serviceRequests.createdAt}, 'YYYY-MM')`)
        .orderBy(sql`TO_CHAR(${serviceRequests.createdAt}, 'YYYY-MM')`),

      // 4. Completed by completed_at month
      db
        .select({
          month: sql<string>`TO_CHAR(${serviceRequests.completedAt}, 'YYYY-MM')`,
          cnt:   sql<number>`COUNT(*)::int`,
        })
        .from(serviceRequests)
        .where(baseCompleted)
        .groupBy(sql`TO_CHAR(${serviceRequests.completedAt}, 'YYYY-MM')`)
        .orderBy(sql`TO_CHAR(${serviceRequests.completedAt}, 'YYYY-MM')`),

      // 5. Rejected by rejected_at month
      db
        .select({
          month: sql<string>`TO_CHAR(${serviceRequests.rejectedAt}, 'YYYY-MM')`,
          cnt:   sql<number>`COUNT(*)::int`,
        })
        .from(serviceRequests)
        .where(baseRejected)
        .groupBy(sql`TO_CHAR(${serviceRequests.rejectedAt}, 'YYYY-MM')`)
        .orderBy(sql`TO_CHAR(${serviceRequests.rejectedAt}, 'YYYY-MM')`),

      // 6. Priority distribution (by received cohort)
      db
        .select({
          priority: serviceRequests.priority,
          count:    sql<number>`COUNT(*)::int`,
        })
        .from(serviceRequests)
        .where(baseCreated)
        .groupBy(serviceRequests.priority)
        .orderBy(sql`COUNT(*) DESC`),
    ]);

    // Merge 3 monthly series into one sorted array
    const monthMap = new Map<string, { receivedCount: number; completedCount: number; rejectedCount: number }>();
    for (const r of receivedByMonth) {
      monthMap.set(r.month, { receivedCount: r.cnt, completedCount: 0, rejectedCount: 0 });
    }
    for (const r of completedByMonth) {
      const e = monthMap.get(r.month) ?? { receivedCount: 0, completedCount: 0, rejectedCount: 0 };
      e.completedCount = r.cnt;
      monthMap.set(r.month, e);
    }
    for (const r of rejectedByMonth) {
      const e = monthMap.get(r.month) ?? { receivedCount: 0, completedCount: 0, rejectedCount: 0 };
      e.rejectedCount = r.cnt;
      monthMap.set(r.month, e);
    }
    const byMonth = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, c]) => ({ month, ...c }));

    return {
      ok: true,
      data: {
        scope,
        metrics: {
          totalReceivedCount: metricsRow?.totalReceived   ?? 0,
          completedCount:     metricsRow?.completedAction ?? 0,
          inProgressCount:    metricsRow?.pendingCohort   ?? 0,
          rejectedCount:      metricsRow?.rejectedAction  ?? 0,
          avgCompletionMs:    metricsRow?.avgMs != null ? Math.round(Number(metricsRow.avgMs)) : null,
        },
        byAssignee: assigneeRows
          .filter((r) => r.receivedCohort > 0 || r.completedAction > 0 || r.rejectedAction > 0)
          .map((r) => {
            const cohortDivisor = r.receivedCohort - r.rejectedCohort;
            return {
              assigneeId:      r.assigneeId,
              lastName:        r.lastName,
              firstName:       r.firstName,
              receivedCount:   r.receivedCohort,
              completedCount:  r.completedAction,
              rejectedCount:   r.rejectedAction,
              inProgressCount: r.pendingCohort,
              completionRate:  cohortDivisor > 0
                ? Math.round((r.completedCohort / cohortDivisor) * 1000) / 10
                : null,
              avgCompletionMs: r.avgMs != null ? Math.round(Number(r.avgMs)) : null,
            };
          }),
        byMonth,
        byPriority: priorityRows.map((r) => ({ priority: r.priority, count: r.count })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Тайлан авахад алдаа гарлаа." };
  }
}

// ── getOrgUsersForRequest ─────────────────────────────────────
// Active employees excluding the current user (cannot assign to self).

export async function getOrgUsersForRequest(): Promise<ActionResult<OrgUserOption[]>> {
  try {
    await requireModule("requests");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const primaryU = alias(userOrgUnits, "primary_unit");

    const rows = await withOrg(orgId, (tx) => tx
      .select({
        id:             users.id,
        lastName:       users.lastName,
        firstName:      users.firstName,
        avatarUrl:      users.avatarUrl,
        unitId:         orgUnits.id,
        unitName:       orgUnits.name,
        unitOrderIndex: orgUnits.orderIndex,
      })
      .from(users)
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(primaryU, and(
        eq(primaryU.userId, users.id),
        eq(primaryU.isPrimary, true),
      ))
      .leftJoin(orgUnits, eq(orgUnits.id, primaryU.orgUnitId))
      .leftJoin(positions, eq(positions.id, primaryU.positionId))
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        activeProfileFilter,
        sql`${users.id} != ${session.user.id}`,
      ))
      .orderBy(
        sql`${orgUnits.orderIndex} NULLS LAST`,
        sql`${positions.sortOrder} NULLS LAST`,
        users.lastName,
        users.firstName,
      ));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ажилтнуудын жагсаалт уншихад алдаа гарлаа." };
  }
}
