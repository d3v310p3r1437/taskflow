import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { db } from "@/db";
import { users, serviceRequestAttachments, serviceRequests } from "@/db/schema";
import { getActiveSession, getMyPermissions } from "@/lib/rbac";
import { canManageRequests, canActAsAssignee } from "@/lib/requests/rules";
import { getActingFor } from "@/lib/delegation";
import {
  mimeForStoredExtension, normalizeUploadSegments, resolveInside, PRIVATE_UPLOADS_DIR,
} from "@/lib/storage";
import { and, eq } from "drizzle-orm";
import { requireModule } from "@/lib/modules/state";

interface Params {
  params: Promise<{ attachmentId: string }>;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { attachmentId } = await params;

  const session = await getActiveSession(req.headers);
  if (!session?.user) {
    return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  }

  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("requests"); } catch { return new NextResponse("Олдсонгүй.", { status: 404 }); }

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  if (!userRow) return new NextResponse("Хэрэглэгч олдсонгүй.", { status: 403 });
  const orgId = userRow.organizationId;

  // Load attachment + parent request in one join
  const [row] = await db
    .select({
      fileUrl:     serviceRequestAttachments.fileUrl,
      fileName:    serviceRequestAttachments.fileName,
      fileType:    serviceRequestAttachments.fileType,
      requesterId: serviceRequests.requesterId,
      assigneeId:  serviceRequests.assigneeId,
    })
    .from(serviceRequestAttachments)
    .innerJoin(serviceRequests, eq(serviceRequests.id, serviceRequestAttachments.requestId))
    .where(and(
      eq(serviceRequestAttachments.id,             attachmentId),
      eq(serviceRequestAttachments.organizationId, orgId),
    ))
    .limit(1);

  if (!row) return new NextResponse("Файл олдсонгүй.", { status: 404 });

  // Requester, assignee (or their active substitute — RM-04), or request:manage (Q-28)
  const isParty = row.requesterId === session.user.id || row.assigneeId === session.user.id
    || canActAsAssignee(session.user.id, row, await getActingFor(session.user.id));
  if (!isParty && !canManageRequests(await getMyPermissions())) {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // fileUrl is like /uploads/service-requests/{orgId}/attachments/{filename}
  const PREFIX = "/uploads/";
  if (!row.fileUrl.startsWith(PREFIX)) {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }
  // REQ-002: хэвшсэн сегмент + baseDir дотор resolve; зөвхөн энэ байгууллагын хүсэлтийн хавсралтын хавтас
  const norm = normalizeUploadSegments(row.fileUrl.slice(PREFIX.length).split("/"));
  const [p0, p1, p2] = norm?.policySegments ?? [];
  if (!norm || p0 !== "service-requests" || p1 !== orgId.toLowerCase() || p2 !== "attachments") {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }
  const relativePath = norm.key;
  let filePath: string;
  try {
    filePath = resolveInside(PRIVATE_UPLOADS_DIR, relativePath);
  } catch {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }

  try {
    const buffer   = await fs.readFile(filePath);
    // REQ-005: Content-Type-ийг DB-ийн (клиентээс ирсэн байж болох) fileType-аас биш, хадгалсан өргөтгөлөөс
    const ext      = relativePath.includes(".") ? relativePath.split(".").pop()!.toLowerCase() : "";
    const mimeType = mimeForStoredExtension(ext);
    const disposition = `attachment; filename*=UTF-8''${encodeURIComponent(row.fileName)}`;

    return new NextResponse(buffer, {
      status:  200,
      headers: {
        "Content-Type":        mimeType,
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Content-Length":      String(buffer.byteLength),
        "Cache-Control":       "private, no-cache",
      },
    });
  } catch {
    return new NextResponse("Файл уншихад алдаа гарлаа.", { status: 500 });
  }
}
