import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  repositoryFiles,
  folders,
  folderShares,
  orgUnits,
  userOrgUnits,
  users,
  roles,
  userRoles,
  rolePermissions,
  permissions,
} from "@/db/schema";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { getActiveSession } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { normalizeUploadSegments, resolveInside, PRIVATE_UPLOADS_DIR } from "@/lib/storage";
import { requireModule } from "@/lib/modules/state";

interface Params {
  params: Promise<{ fileId: string }>;
}

async function resolveUserPermissions(userId: string, userOrgId: string): Promise<string[]> {
  // RLS: the user's roles are read in the user's own organization context.
  const roleIdRows = await withOrg(userOrgId, (tx) => tx
    .select({ roleId: userRoles.roleId, roleName: roles.name, isSystem: roles.isSystem })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId)));

  if (roleIdRows.some((r) => r.isSystem && r.roleName === "super-admin")) return ["*"];
  if (roleIdRows.length === 0) return [];

  const granted = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, roleIdRows.map((r) => r.roleId)));

  return [...new Set(granted.map((p) => p.key))];
}

async function canUserViewFolder(
  userId: string,
  orgId: string,
  folderId: string
): Promise<boolean> {
  const [unitRows, userUnitRows, userPositionRows, shareRows, folderRows] = await Promise.all([
    db.select({ id: orgUnits.id, parentId: orgUnits.parentId }).from(orgUnits).where(eq(orgUnits.organizationId, orgId)),
    db.select({ orgUnitId: userOrgUnits.orgUnitId }).from(userOrgUnits).where(eq(userOrgUnits.userId, userId)),
    db.select({ positionId: userOrgUnits.positionId }).from(userOrgUnits).where(and(eq(userOrgUnits.userId, userId), isNotNull(userOrgUnits.positionId))),
    db.select({ folderId: folderShares.folderId, targetType: folderShares.targetType, targetId: folderShares.targetId }).from(folderShares).where(eq(folderShares.organizationId, orgId)),
    db.select({ id: folders.id, parentId: folders.parentId }).from(folders).where(eq(folders.organizationId, orgId)),
  ]);

  const userUnitSet = new Set(userUnitRows.map((r) => r.orgUnitId));
  const userPositionSet = new Set(
    userPositionRows.map((r) => r.positionId).filter((id): id is string => id !== null)
  );

  const unitChildMap = new Map<string, string[]>();
  for (const u of unitRows) {
    if (u.parentId) {
      if (!unitChildMap.has(u.parentId)) unitChildMap.set(u.parentId, []);
      unitChildMap.get(u.parentId)!.push(u.id);
    }
  }

  const sharesMap = new Map<string, { targetType: string; targetId: string }[]>();
  for (const s of shareRows) {
    if (!sharesMap.has(s.folderId)) sharesMap.set(s.folderId, []);
    sharesMap.get(s.folderId)!.push({ targetType: s.targetType, targetId: s.targetId });
  }

  const folderParentMap = new Map<string, string | null>();
  for (const f of folderRows) folderParentMap.set(f.id, f.parentId ?? null);

  function unitSubtreeContainsUserUnit(rootId: string): boolean {
    const q = [rootId];
    const visited = new Set<string>();
    while (q.length > 0) {
      const id = q.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      if (userUnitSet.has(id)) return true;
      for (const child of unitChildMap.get(id) ?? []) q.push(child);
    }
    return false;
  }

  const visited = new Set<string>();
  let currentId: string | null = folderId;
  while (currentId) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const shares = sharesMap.get(currentId);
    if (shares && shares.length > 0) {
      for (const share of shares) {
        if (share.targetType === "user" && share.targetId === userId) return true;
        if (share.targetType === "position" && userPositionSet.has(share.targetId)) return true;
        if (share.targetType === "unit" && unitSubtreeContainsUserUnit(share.targetId)) return true;
      }
      return false;
    }
    currentId = folderParentMap.get(currentId) ?? null;
  }
  return false; // fail-closed
}

const INLINE_TYPES = new Set([
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp",
  "application/pdf",
  "video/mp4", "video/webm", "video/quicktime",
]);

export async function GET(req: NextRequest, { params }: Params) {
  const { fileId } = await params;

  const session = await getActiveSession(req.headers);
  if (!session?.user) {
    return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  }

  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("files"); } catch { return new NextResponse("Олдсонгүй.", { status: 404 }); }

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  if (!userRow) return new NextResponse("Хэрэглэгч олдсонгүй.", { status: 404 });
  const orgId = userRow.organizationId;

  const [file] = await db
    .select({
      id: repositoryFiles.id,
      name: repositoryFiles.name,
      fileUrl: repositoryFiles.fileUrl,
      fileType: repositoryFiles.fileType,
      folderId: repositoryFiles.folderId,
    })
    .from(repositoryFiles)
    .where(and(eq(repositoryFiles.id, fileId), eq(repositoryFiles.organizationId, orgId)))
    .limit(1);

  if (!file) return new NextResponse("Файл олдсонгүй.", { status: 404 });

  const userPerms = await resolveUserPermissions(session.user.id, orgId);
  const canManage = userPerms.includes("*") || userPerms.includes("files:manage");
  const hasAccess = canManage || (await canUserViewFolder(session.user.id, orgId, file.folderId));

  if (!hasAccess) {
    return new NextResponse("Хандах эрхгүй.", { status: 403 });
  }

  const expectedPrefix = `/uploads/repository/${orgId}/`;
  if (!file.fileUrl.startsWith(expectedPrefix)) {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }

  // FILE-005: хэвшсэн сегмент + baseDir дотор resolve (traversal / "." / "%2F" хамгаалалт)
  const norm = normalizeUploadSegments(file.fileUrl.slice("/uploads/".length).split("/"));
  let filePath: string;
  try {
    if (!norm) throw new Error("unsafe");
    filePath = resolveInside(PRIVATE_UPLOADS_DIR, norm.key);
  } catch {
    return new NextResponse("Файлын зам буруу байна.", { status: 400 });
  }

  const inline = req.nextUrl.searchParams.get("inline") === "1";
  const mimeType = file.fileType ?? "application/octet-stream";
  const disposition =
    inline && INLINE_TYPES.has(mimeType)
      ? `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`
      : `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`;

  try {
    const buffer = await fs.readFile(filePath);

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "file.downloaded",
      targetType: "repository_file",
      targetId: file.id,
      targetLabel: file.name,
      summary: `"${file.name}" файл татагдлаа.`,
    });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-cache",
      },
    });
  } catch {
    return new NextResponse("Файл уншихад алдаа гарлаа.", { status: 500 });
  }
}
