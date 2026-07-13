"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  serviceRequests,
  serviceRequestAttachments,
} from "@/db/schema/service-requests";
import { users, userOrgUnits } from "@/db/schema/users";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { activeProfileFilter } from "@/lib/leave-guard";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  createRequestSchema,
  completeRequestSchema,
  rejectRequestSchema,
} from "@/lib/validators/service-requests";
import { eq, and, desc, count, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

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
};

export type OrgUserOption = {
  id:        string;
  lastName:  string;
  firstName: string;
  avatarUrl: string | null;
};

// ── createRequest ─────────────────────────────────────────────

export async function createRequest(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = createRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { title, body, assigneeId, priority, attachments = [] } = parsed.data;

    if (assigneeId === session.user.id) {
      return { ok: false, error: "Өөртөө хүсэлт илгээх боломжгүй.", fieldErrors: { assigneeId: "Өөртөө хүсэлт илгээх боломжгүй." } };
    }

    // Verify assignee belongs to same org and is active
    const [assigneeRow] = await db
      .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(and(
        eq(users.id, assigneeId),
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        activeProfileFilter,
      ))
      .limit(1);

    if (!assigneeRow) {
      return { ok: false, error: "Хүлээн авагч олдсонгүй.", fieldErrors: { assigneeId: "Хүлээн авагч олдсонгүй." } };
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
        const expectedPrefix = `/uploads/service-requests/${orgId}/attachments/`;
        const validAttachments = attachments.filter((a) => a.fileUrl.startsWith(expectedPrefix));
        if (validAttachments.length > 0) {
          await tx.insert(serviceRequestAttachments).values(
            validAttachments.map((a) => ({
              requestId:      inserted.id,
              organizationId: orgId,
              fileUrl:        a.fileUrl,
              fileName:       a.fileName,
              fileType:       a.fileType,
              fileSize:       a.fileSize,
            })),
          );
        }
      }
    });

    const actorName = requesterRow
      ? `${requesterRow.lastName}.${requesterRow.firstName.charAt(0)}`
      : "Хэрэглэгч";

    void notify({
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
        eq(serviceRequests.assigneeId,     session.user.id),
      ))
      .orderBy(
        // New (unread) first, then by createdAt desc
        sql`CASE WHEN ${serviceRequests.status} = 'new' THEN 0 ELSE 1 END`,
        desc(serviceRequests.createdAt),
      );

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Хүсэлтүүдийг уншихад алдаа гарлаа." };
  }
}

// ── getUnreadRequestCount ─────────────────────────────────────

export async function getUnreadRequestCount(): Promise<number> {
  try {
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
// Also auto-transitions "new" → "in_progress" when opened by assignee.

export async function getRequestById(
  id: string,
): Promise<ActionResult<RequestDetail>> {
  try {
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
    if (!isRequester && !isAssignee) {
      return { ok: false, error: "Хандах эрхгүй." };
    }

    // Auto-transition: assignee opens a "new" request → "in_progress"
    if (isAssignee && row.status === "new") {
      const now = new Date();
      await db
        .update(serviceRequests)
        .set({ status: "in_progress", readAt: now, updatedAt: now })
        .where(eq(serviceRequests.id, id));

      row.status = "in_progress";
      row.readAt = now;

      revalidatePath("/requests");
      revalidatePath(`/requests/${id}`);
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
      data: { ...row, attachments },
    };
  } catch {
    return { ok: false, error: "Хүсэлт уншихад алдаа гарлаа." };
  }
}

// ── completeRequest ───────────────────────────────────────────

export async function completeRequest(
  id: string,
  raw: unknown,
): Promise<ActionResult> {
  try {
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
    if (row.assigneeId !== session.user.id) return { ok: false, error: "Зөвхөн хүлээн авагч гүйцэтгэж болно." };
    if (row.status === "completed" || row.status === "rejected") {
      return { ok: false, error: "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй." };
    }

    const now = new Date();
    await db
      .update(serviceRequests)
      .set({ status: "completed", completionNote, completedAt: now, updatedAt: now })
      .where(eq(serviceRequests.id, id));

    const [actorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    const actorName = actorRow ? `${actorRow.lastName}.${actorRow.firstName.charAt(0)}` : "Хэрэглэгч";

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
    });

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
    if (row.assigneeId !== session.user.id) return { ok: false, error: "Зөвхөн хүлээн авагч татгалзаж болно." };
    if (row.status === "completed" || row.status === "rejected") {
      return { ok: false, error: "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй." };
    }

    const now = new Date();
    await db
      .update(serviceRequests)
      .set({ status: "rejected", rejectionReason, rejectedAt: now, updatedAt: now })
      .where(eq(serviceRequests.id, id));

    const [actorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    const actorName = actorRow ? `${actorRow.lastName}.${actorRow.firstName.charAt(0)}` : "Хэрэглэгч";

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
    });

    revalidatePath("/requests");
    revalidatePath(`/requests/${id}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хүсэлт татгалзахад алдаа гарлаа." };
  }
}

// ── getOrgUsersForRequest ─────────────────────────────────────
// Active employees excluding the current user (cannot assign to self).

export async function getOrgUsersForRequest(): Promise<ActionResult<OrgUserOption[]>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const rows = await db
      .selectDistinct({
        id:        users.id,
        lastName:  users.lastName,
        firstName: users.firstName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .innerJoin(userOrgUnits, eq(userOrgUnits.userId, users.id))
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        activeProfileFilter,
        sql`${users.id} != ${session.user.id}`,
      ))
      .orderBy(users.lastName, users.firstName);

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ажилтнуудын жагсаалт уншихад алдаа гарлаа." };
  }
}
