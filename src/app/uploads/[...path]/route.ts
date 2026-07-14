import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { users, roles, userRoles, rolePermissions, permissions } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";

// UUID format — no extension (distinguishes orgId from filename)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Prefixes where path[0] is a folder name and path[1] is the orgId
const PREFIX_FIRST = new Set(["chat", "letters", "briefings", "announcements", "tasks", "service-requests", "feed", "quiz"]);

// Sub-folders under {orgId}/ that require hr:read permission.
// employee-photos is excluded — photos are shown as avatars to all org members.
const HR_SUBFOLDERS = new Set(["hr-docs"]);

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg",
  png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  mp3: "audio/mpeg", wav: "audio/wav",
  zip: "application/zip", rar: "application/x-rar-compressed",
  txt: "text/plain",
};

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
  const session = await auth.api.getSession({ headers: req.headers });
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

  // Serve file from private storage
  const filePath = path.join(process.cwd(), "private", "uploads", ...segments);

  try {
    const buffer = await fs.readFile(filePath);
    const filename = segments[segments.length - 1] ?? "";
    const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
    const mimeType = EXT_MIME[ext] ?? "application/octet-stream";

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "private, no-cache",
        "Content-Length": String(buffer.byteLength),
      },
    });
  } catch {
    return new NextResponse("Файл олдсонгүй.", { status: 404 });
  }
}
