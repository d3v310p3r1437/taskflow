import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getActiveSession } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { getPetitionFile } from "@/lib/petitions/core";
import { resolvePetitionAccess } from "@/lib/petitions/scope";
import { mimeForStoredExtension, normalizeUploadSegments, resolveInside, PRIVATE_UPLOADS_DIR } from "@/lib/storage";

const PREFIX = "/uploads/";
const notFound = () => new NextResponse("Файл олдсонгүй.", { status: 404 });

/** MP-19: a petition or answer scan — only for people who may see the citizen's data. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { attachmentId } = await params;
  const session = await getActiveSession(req.headers);
  if (!session?.user) return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  try { await requireModule("petitions"); } catch { return notFound(); }
  if (!z.string().uuid().safeParse(attachmentId).success) return notFound();

  const userId = session.user.id;
  const [me] = await db.select({ orgId: users.organizationId }).from(users).where(eq(users.id, userId)).limit(1);
  if (!me?.orgId) return notFound();
  const file = await getPetitionFile({ orgId: me.orgId, userId, access: await resolvePetitionAccess(userId, me.orgId) }, attachmentId);
  if (!file) return notFound();

  const norm = file.fileUrl.startsWith(PREFIX) ? normalizeUploadSegments(file.fileUrl.slice(PREFIX.length).split("/")) : null;
  const [folder, org] = norm?.policySegments ?? [];
  if (!norm || folder !== "petitions" || org !== me.orgId.toLowerCase()) return notFound();
  try {
    const buffer = await fs.readFile(resolveInside(PRIVATE_UPLOADS_DIR, norm.key));
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": mimeForStoredExtension(norm.key.split(".").pop()!.toLowerCase()),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return notFound();
  }
}
