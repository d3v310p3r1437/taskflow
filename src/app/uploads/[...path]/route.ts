import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { db } from "@/db";
import {
  users, roles, userRoles, rolePermissions, permissions,
  messageAttachments, chatMessages, conversationMembers,
} from "@/db/schema";
import { getActiveSession } from "@/lib/rbac";
import { mimeForStoredExtension } from "@/lib/storage";
import { and, eq, inArray } from "drizzle-orm";

// UUID format — no extension (distinguishes orgId from filename)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Prefixes where path[0] is a folder name and path[1] is the orgId
const PREFIX_FIRST = new Set(["chat", "letters", "briefings", "announcements", "tasks", "service-requests", "feed", "quiz"]);

// Sub-folders under {orgId}/ that require hr:read permission.
// employee-photos is excluded — photos are shown as avatars to all org members.
const HR_SUBFOLDERS = new Set(["hr-docs"]);

/**
 * FILE-005/REQ-002: chat файлыг зөвхөн тухайн чатын гишүүд татна (мессежийн хавсралтаар холбогдсон).
 * Холбогдоогүй (илгээгдээгүй) файл → татгалзана.
 */
async function isChatFileVisible(fileUrl: string, userId: string, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: messageAttachments.id })
    .from(messageAttachments)
    .innerJoin(chatMessages, eq(chatMessages.id, messageAttachments.messageId))
    .innerJoin(conversationMembers, and(
      eq(conversationMembers.conversationId, chatMessages.conversationId),
      eq(conversationMembers.userId, userId),
    ))
    .where(and(eq(messageAttachments.organizationId, orgId), eq(messageAttachments.fileUrl, fileUrl)))
    .limit(1);
  return !!row;
}

async function resolveUserPermissions(userId: string): Promise<string[]> {
  const roleRows = await db
    .select({ roleId: userRoles.roleId, roleName: roles.name, isSystem: roles.isSystem })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));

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
  const { path: segments } = await params;

  // Path traversal protection
  const joined = segments.join("/");
  if (!joined || joined.includes("..") || joined.includes("\0") || joined.includes("//") || joined.includes("\\")) {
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
  const sessionOrgId = userRow.organizationId;

  const first = segments[0] ?? "";

  // Repository files must go through /api/files/{id}/download (full folder-share check)
  if (first === "repository") {
    return new NextResponse(
      "Файлын санг /api/files/{id}/download замаар татна уу.",
      { status: 403 }
    );
  }

  // Determine fileOrgId and whether HR permission is needed
  let fileOrgId: string | null = null;
  let requireHrRead = false;

  if (PREFIX_FIRST.has(first)) {
    // Format: {prefix}/{orgId}/{file} — orgId required (fail-closed for old no-orgId files)
    const second = segments[1] ?? "";
    if (!UUID_RE.test(second)) {
      // Old-format file without orgId in path — deny to prevent cross-tenant reads
      return new NextResponse("Хандах эрхгүй.", { status: 403 });
    }
    fileOrgId = second;
  } else if (UUID_RE.test(first)) {
    // Format: {orgId}/{subfolder}/{file}  (HR, employee-photos)
    fileOrgId = first;
    const subfolder = segments[1] ?? "";
    if (HR_SUBFOLDERS.has(subfolder)) {
      requireHrRead = true;
    }
  } else {
    return new NextResponse("Хандах боломжгүй.", { status: 403 });
  }

  // Resolve permissions once
  const perms = await resolveUserPermissions(session.user.id);
  const isSuperAdmin = perms.includes("*");

  // Org isolation — file must belong to the session's org (super-admin bypasses)
  if (fileOrgId && !isSuperAdmin && fileOrgId !== sessionOrgId) {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // HR permission check
  if (requireHrRead && !isSuperAdmin && !perms.includes("hr:read")) {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // FILE-005/REQ-002: хүсэлтийн хавсралтыг зөвхөн талуудыг шалгадаг /api/requests/attachments/{id}-ээр
  if (first === "service-requests" && segments[2] === "attachments") {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  // FILE-005: чатын файл — зөвхөн тухайн чатын гишүүд (super-admin зориуд тойрно)
  if (first === "chat" && !isSuperAdmin && fileOrgId) {
    if (!(await isChatFileVisible(`/uploads/${joined}`, session.user.id, fileOrgId))) {
      return new NextResponse("Хандах эрхгүй.", { status: 403 });
    }
  }

  // Serve file from private storage
  const filePath = path.join(process.cwd(), "private", "uploads", ...segments);

  try {
    const buffer = await fs.readFile(filePath);
    const filename = segments[segments.length - 1] ?? "";
    const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
    const mimeType = mimeForStoredExtension(ext);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-cache",
        "Content-Length": String(buffer.byteLength),
      },
    });
  } catch {
    return new NextResponse("Файл олдсонгүй.", { status: 404 });
  }
}
