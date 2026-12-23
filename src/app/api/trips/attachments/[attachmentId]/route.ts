import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { businessTripAttachments } from "@/db/schema/trips";
import { getActiveSession } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { canViewTrip } from "@/lib/trips/core";
import { resolveTripScope } from "@/lib/trips/scope";
import { mimeForStoredExtension, normalizeUploadSegments, resolveInside, PRIVATE_UPLOADS_DIR } from "@/lib/storage";

const PREFIX = "/uploads/";
const notFound = () => new NextResponse("Файл олдсонгүй.", { status: 404 });

/** MP-17: a trip report attachment — only for people who may open the trip itself. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { attachmentId } = await params;
  const session = await getActiveSession(req.headers);
  if (!session?.user) return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  try { await requireModule("trips"); } catch { return notFound(); }
  if (!z.string().uuid().safeParse(attachmentId).success) return notFound();

  const userId = session.user.id;
  const [me] = await db.select({ orgId: users.organizationId }).from(users).where(eq(users.id, userId)).limit(1);
  if (!me?.orgId) return notFound();
  const [row] = await db.select({ tripId: businessTripAttachments.tripId, fileUrl: businessTripAttachments.fileUrl, fileName: businessTripAttachments.fileName })
    .from(businessTripAttachments)
    .where(and(eq(businessTripAttachments.id, attachmentId), eq(businessTripAttachments.organizationId, me.orgId))).limit(1);
  if (!row || !(await canViewTrip({ orgId: me.orgId, userId, scope: await resolveTripScope(userId, me.orgId) }, row.tripId))) return notFound();

  const norm = row.fileUrl.startsWith(PREFIX) ? normalizeUploadSegments(row.fileUrl.slice(PREFIX.length).split("/")) : null;
  const [folder, org] = norm?.policySegments ?? [];
  if (!norm || folder !== "trips" || org !== me.orgId.toLowerCase()) return notFound();
  try {
    const buffer = await fs.readFile(resolveInside(PRIVATE_UPLOADS_DIR, norm.key));
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": mimeForStoredExtension(norm.key.split(".").pop()!.toLowerCase()),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-cache",
      },
    });
  } catch {
    return notFound();
  }
}
