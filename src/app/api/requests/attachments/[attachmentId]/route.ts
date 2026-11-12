import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { db } from "@/db";
import { users, serviceRequestAttachments, serviceRequests } from "@/db/schema";
import { getActiveSession } from "@/lib/rbac";
import { mimeForStoredExtension } from "@/lib/storage";
import { and, eq } from "drizzle-orm";

interface Params {
  params: Promise<{ attachmentId: string }>;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { attachmentId } = await params;

  const session = await getActiveSession(req.headers);
  if (!session?.user) {
    return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  }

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

  // Only requester and assignee may download
  const isParty = row.requesterId === session.user.id || row.assigneeId === session.user.id;
  if (!isParty) return new NextResponse("Хандах эрхгүй.", { status: 403 });

  // fileUrl is like /uploads/service-requests/{orgId}/attachments/{filename}
  const PREFIX = "/uploads/";
  if (!row.fileUrl.startsWith(PREFIX)) {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }
  const relativePath = row.fileUrl.slice(PREFIX.length);
  if (relativePath.includes("..") || relativePath.includes("\0") || relativePath.includes("//") || relativePath.includes("\\")) {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }

  const filePath = path.join(process.cwd(), "private", "uploads", relativePath);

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
