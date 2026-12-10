import { resolveActor } from "@/lib/delegation/rules";

/**
 * RM-04: the assignee, or their active substitute — never on the substitute's own request
 * (`actingFor` = delegator ids the session user substitutes today).
 */
export function canActAsAssignee(sessionUserId: string, row: { assigneeId: string; requesterId: string }, actingFor: readonly string[] = []): boolean {
  return resolveActor(sessionUserId, row.assigneeId, actingFor, row.requesterId) !== null;
}

/** Үйлчилгээний хүсэлтийн төлөвийн цэвэр дүрмүүд (DB/session-гүй). */

const FINAL_STATUSES = ["completed", "rejected"];

/** Хүсэлтийг гүйцэтгэх: зөвхөн хүлээн авагч, дууссан/татгалзсан биш. */
export function checkCompleteRequest(
  sessionUserId: string,
  row: { assigneeId: string; requesterId: string; status: string },
  actingFor: readonly string[] = [],
): string | null {
  if (!canActAsAssignee(sessionUserId, row, actingFor)) return "Зөвхөн хүлээн авагч (эсвэл түүний орлогч) гүйцэтгэж болно.";
  if (FINAL_STATUSES.includes(row.status)) {
    return "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй.";
  }
  return null;
}

/** Хүсэлтээс татгалзах: зөвхөн хүлээн авагч, дууссан/татгалзсан биш. */
export function checkRejectRequest(
  sessionUserId: string,
  row: { assigneeId: string; requesterId: string; status: string },
  actingFor: readonly string[] = [],
): string | null {
  if (!canActAsAssignee(sessionUserId, row, actingFor)) return "Зөвхөн хүлээн авагч (эсвэл түүний орлогч) татгалзаж болно.";
  if (FINAL_STATUSES.includes(row.status)) {
    return "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй.";
  }
  return null;
}

/**
 * Q-47 / REQ-003: хүсэлтийг нээх нь төлвийг өөрчлөхгүй — зөвхөн уншсан огноо (read_at) тэмдэглэнэ,
 * түүнийг ч render дотор биш, клиентийн action-аар (prefetch/bot GET "уншсан" болгохгүй).
 */
export function shouldMarkRead(isAssignee: boolean, readAt: Date | null): boolean {
  return isAssignee && readAt === null;
}

/** Q-47: "Хүлээн авлаа" — зөвхөн хүлээн авагч, зөвхөн new → in_progress. */
export function checkAcceptRequest(
  sessionUserId: string,
  row: { assigneeId: string; requesterId: string; status: string },
  actingFor: readonly string[] = [],
): string | null {
  if (!canActAsAssignee(sessionUserId, row, actingFor)) return "Зөвхөн хүлээн авагч (эсвэл түүний орлогч) хүлээн авч болно.";
  if (row.status !== "new") return "Зөвхөн шинэ хүсэлтийг хүлээн авна.";
  return null;
}

/** Q-28: request:manage (эсвэл *) — бүх хүсэлтийг харах, хүлээн авагчийг солих. */
export function canManageRequests(perms: string[]): boolean {
  return perms.includes("*") || perms.includes("request:manage");
}

/** Q-28 / REQ-004: хүлээн авагчийг солих шалгалт (эрх нь canManageRequests-ээр тусад нь). */
export function checkReassignRequest(
  row: { assigneeId: string; requesterId: string; status: string },
  newAssigneeId: string,
): string | null {
  if (FINAL_STATUSES.includes(row.status)) return "Дууссан буюу татгалзсан хүсэлтийг шилжүүлэх боломжгүй.";
  if (newAssigneeId === row.assigneeId) return "Хүсэлт аль хэдийн энэ хүнд байна.";
  if (newAssigneeId === row.requesterId) return "Хүсэлтийг илгээгчид нь шилжүүлэх боломжгүй.";
  return null;
}

/** Хавсралтын URL-ын зөвшөөрөгдсөн угтвар (өөрийн байгууллагын хавтас). */
export function requestAttachmentPrefix(orgId: string): string {
  return `/uploads/service-requests/${orgId}/attachments/`;
}
