/** Үйлчилгээний хүсэлтийн төлөвийн цэвэр дүрмүүд (DB/session-гүй). */

const FINAL_STATUSES = ["completed", "rejected"];

/** Хүсэлтийг гүйцэтгэх: зөвхөн хүлээн авагч, дууссан/татгалзсан биш. */
export function checkCompleteRequest(
  sessionUserId: string,
  row: { assigneeId: string; status: string },
): string | null {
  if (row.assigneeId !== sessionUserId) return "Зөвхөн хүлээн авагч гүйцэтгэж болно.";
  if (FINAL_STATUSES.includes(row.status)) {
    return "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй.";
  }
  return null;
}

/** Хүсэлтээс татгалзах: зөвхөн хүлээн авагч, дууссан/татгалзсан биш. */
export function checkRejectRequest(
  sessionUserId: string,
  row: { assigneeId: string; status: string },
): string | null {
  if (row.assigneeId !== sessionUserId) return "Зөвхөн хүлээн авагч татгалзаж болно.";
  if (FINAL_STATUSES.includes(row.status)) {
    return "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй.";
  }
  return null;
}

/** getRequest: хүлээн авагч "new" хүсэлтийг нээхэд автоматаар in_progress болгох эсэх. */
export function shouldAutoStartOnOpen(isAssignee: boolean, status: string): boolean {
  return isAssignee && status === "new";
}

/** Хавсралтын URL-ын зөвшөөрөгдсөн угтвар (өөрийн байгууллагын хавтас). */
export function requestAttachmentPrefix(orgId: string): string {
  return `/uploads/service-requests/${orgId}/attachments/`;
}
