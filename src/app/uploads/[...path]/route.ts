import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  users, roles, userRoles, rolePermissions, permissions,
  messageAttachments, chatMessages, conversationMembers,
} from "@/db/schema";
import { getActiveSession } from "@/lib/rbac";
import {
  mimeForStoredExtension, normalizeUploadSegments, resolveInside, safeDownloadName, PRIVATE_UPLOADS_DIR,
} from "@/lib/storage";
import { classifyUploadPath, isInlineImageMime } from "@/lib/storage/upload-access";
import { and, eq, inArray } from "drizzle-orm";

/**
 * FILE-005/REQ-002: chat файлыг зөвхөн тухайн чатын гишүүд татна (мессежийн хавсралтаар холбогдсон).
 * Холбогдоогүй (илгээгдээгүй) файл → татгалзана.
 */
async function isChatFileVisible(fileUrl: string, userId: string, orgId: string): Promise<boolean> {
  // RLS: chat_messages is read in the file's organization context.
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ id: messageAttachments.id })
    .from(messageAttachments)
    .innerJoin(chatMessages, eq(chatMessages.id, messageAttachments.messageId))
    .innerJoin(conversationMembers, and(
      eq(conversationMembers.conversationId, chatMessages.conversationId),
      eq(conversationMembers.userId, userId),
    ))
    .where(and(eq(messageAttachments.organizationId, orgId), eq(messageAttachments.fileUrl, fileUrl)))
    .limit(1));
  return !!row;
}

async function resolveUserPermissions(userId: string, userOrgId: string): Promise<string[]> {
  // RLS: the user's roles are read in the user's own organization context.
  const roleRows = await withOrg(userOrgId, (tx) => tx
    .select({ roleId: userRoles.roleId, roleName: roles.name, isSystem: roles.isSystem })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId)));

  if (roleRows.some((r) => r.isSystem && r.roleName === "super-admin")) return ["*"];
  if (roleRows.length === 0) return [];

  const granted = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, roleRows.map((r) => r.roleId)));

  return [...new Set(granted.map((p) => p.key))];
}

interface Params {
  params: Promise<{ path: string[] }>;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { path: rawSegments } = await params;

  // FILE-005/REQ-002: хоосон / "." / ".." / decode-ийн дараа "/" "\" агуулсан сегментийг татгалзаж,
  // бүх бодлогын шалгалтыг хэвшсэн, жижиг үсэгтэй замаар хийнэ.
  const norm = normalizeUploadSegments(rawSegments);
  if (!norm) return new NextResponse("Хандах боломжгүй.", { status: 400 });

  let filePath: string;
  try {
    filePath = resolveInside(PRIVATE_UPLOADS_DIR, norm.key);
  } catch {
    return new NextResponse("Хандах боломжгүй.", { status: 400 });
  }

  // Session check
  const session = await getActiveSession(req.headers);
  if (!session?.user) {
    return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  }

  // Read org from DB — never trust client
  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  if (!userRow) return new NextResponse("Хэрэглэгч олдсонгүй.", { status: 403 });
  const sessionOrgId = userRow.organizationId.toLowerCase();

  const policy = classifyUploadPath(norm.policySegments);
  if (!policy.allow) {
    if (policy.reason === "repository") {
      return new NextResponse("Файлын санг /api/files/{id}/download замаар татна уу.", { status: 403 });
    }
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // Resolve permissions once
  const perms = await resolveUserPermissions(session.user.id, userRow.organizationId);
  const isSuperAdmin = perms.includes("*");

  // Org isolation — file must belong to the session's org (super-admin bypasses)
  if (!isSuperAdmin && policy.fileOrgId !== sessionOrgId) {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // HR permission check
  if (policy.requireHrRead && !isSuperAdmin && !perms.includes("hr:read")) {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // FILE-005: чатын файл — зөвхөн тухайн чатын гишүүд (super-admin зориуд тойрно).
  // URL-ийг эх бичлэгээр нь тулгана — өөр үсгийн хэлбэр DB-тэй таарахгүй тул татгалзана.
  if (policy.isChat && !isSuperAdmin) {
    if (!(await isChatFileVisible(`/uploads/${norm.key}`, session.user.id, policy.fileOrgId))) {
      return new NextResponse("Хандах эрхгүй.", { status: 403 });
    }
  }

  try {
    const buffer = await fs.readFile(filePath);
    const filename = norm.segments[norm.segments.length - 1] ?? "";
    const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
    const mimeType = mimeForStoredExtension(ext);

    const headers: Record<string, string> = {
      "Content-Type": mimeType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-cache",
      "Content-Length": String(buffer.byteLength),
    };
    // Зургаас бусад бүх төрлийг татах (attachment) хэлбэрээр — браузерт render хийлгэхгүй
    if (!isInlineImageMime(mimeType)) {
      headers["Content-Disposition"] = `attachment; filename="${safeDownloadName(filename)}"`;
    }

    return new NextResponse(buffer, { status: 200, headers });
  } catch {
    return new NextResponse("Файл олдсонгүй.", { status: 404 });
  }
}
