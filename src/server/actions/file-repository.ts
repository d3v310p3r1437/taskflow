"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { folders, repositoryFiles, folderShares, orgUnits, userOrgUnits, users, positions, permissions, rolePermissions, userRoles } from "@/db/schema";
import { notify } from "@/lib/notify";
import { requirePermission, requireSession, getMyPermissions, getSessionOrgId, getAuthContext, AuthError } from "@/lib/rbac";

/** FILE-002 / D-17: файлын сангийн админ (бусдын болон эзэнгүй файл/хавтас, эзэмшил шилжүүлэх). */
async function hasFilesAdmin(): Promise<boolean> {
  const ctx = await getAuthContext();
  return ctx.isSuperAdmin || ctx.perms.has("files:admin");
}
import { privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS } from "@/lib/storage";
import { attachUploads, forgetUpload } from "@/lib/storage/registry";
import { fileExtension, typeByExtension } from "@/lib/storage/validate-upload";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  createFolderSchema,
  renameFolderSchema,
  renameFileSchema,
  setFolderSharesSchema,
  moveFolderSchema,
  moveFileSchema,
  registerRepositoryFileSchema,
  transferOwnershipSchema,
  type FolderShareTarget,
} from "@/lib/validators/files";
import { and, eq, isNull, isNotNull, count, sql, ilike, or, inArray } from "drizzle-orm";
import { formatShortName } from "@/lib/utils/format-short-name";
import { sanitizeRepositoryFileName, checkUploadExtension, canModifyRepositoryItem, uniqueRepositoryName } from "@/lib/files/rules";
import { requireModule } from "@/lib/modules/state";

const MAX_DEPTH = 3;

// ── Types ──────────────────────────────────────────────────────────

export type FolderItem = {
  id: string;
  name: string;
  createdAt: Date;
  createdBy: string | null;
  ownerName: string | null;
  ownerAvatarUrl: string | null;
  ownerInitial: string | null;
  hasShares: boolean;
  shareLabel?: string;
  shareTooltip?: string;
};

export type FileItem = {
  id: string;
  name: string;
  fileType: string | null;
  fileSize: number | null;
  createdAt: Date;
  uploadedBy: string | null;
  ownerName: string | null;
  ownerAvatarUrl: string | null;
  ownerInitial: string | null;
};

export type FolderContents = {
  folders: FolderItem[];
  files: FileItem[];
};

export type BreadcrumbItem = {
  id: string | null;
  name: string;
};

export type FolderShareItem = {
  targetType: "user" | "position" | "unit";
  targetId: string;
};

export type FolderFormData = {
  units: { id: string; name: string }[];
  positions: { id: string; name: string }[];
  users: { id: string; label: string }[];
};

export type SearchResult = {
  type: "folder" | "file";
  id: string;
  name: string;
  parentFolderId: string | null;
  locationLabel: string;
  createdAt: Date;
  fileType?: string | null;
  fileSize?: number | null;
};

export type FolderTreeNode = {
  id: string;
  name: string;
  parentId: string | null;
};

export type FolderContentsCount = {
  fileCount: number;
  folderCount: number;
};

// ── Internal: view-permission context ────────────────────────────

interface ShareEntry { targetType: string; targetId: string }

interface ViewContext {
  userId: string;
  orgId: string;
  userUnitSet: Set<string>;
  userPositionSet: Set<string>;
  unitChildMap: Map<string, string[]>;
  // Pre-loaded once per request — eliminates N+1 tree-walk queries
  sharesMap: Map<string, ShareEntry[]>;        // folderId → its shares
  folderParentMap: Map<string, string | null>; // folderId → parentId
}

/** BFS: returns true if any unit in `rootUnitId`'s subtree is in the user's assigned units. */
function unitSubtreeContainsUserUnit(rootUnitId: string, ctx: ViewContext): boolean {
  const queue = [rootUnitId];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    if (ctx.userUnitSet.has(id)) return true;
    for (const child of ctx.unitChildMap.get(id) ?? []) queue.push(child);
  }
  return false;
}

/**
 * Pure in-memory tree-walk (all data pre-loaded in buildViewContext).
 * Finds nearest ancestor with explicit shares and checks user membership.
 * No governing shares found → fail-closed (false).
 */
function canViewFolder(folderId: string, ctx: ViewContext): boolean {
  const visited = new Set<string>();
  let currentId: string | null = folderId;

  while (currentId) {
    if (visited.has(currentId)) break;
    visited.add(currentId);

    const shares = ctx.sharesMap.get(currentId);
    if (shares && shares.length > 0) {
      for (const share of shares) {
        if (share.targetType === "user" && share.targetId === ctx.userId) return true;
        if (share.targetType === "position" && ctx.userPositionSet.has(share.targetId)) return true;
        if (share.targetType === "unit" && unitSubtreeContainsUserUnit(share.targetId, ctx)) return true;
      }
      return false;
    }

    currentId = ctx.folderParentMap.get(currentId) ?? null;
  }

  return false; // fail-closed
}

/** Loads all data needed for in-memory permission checks in one parallel batch. */
async function buildViewContext(userId: string, orgId: string): Promise<ViewContext> {
  const [unitRows, userUnitRows, userPositionRows, shareRows, folderRows] = await Promise.all([
    db.select({ id: orgUnits.id, parentId: orgUnits.parentId }).from(orgUnits).where(eq(orgUnits.organizationId, orgId)),
    db.select({ orgUnitId: userOrgUnits.orgUnitId }).from(userOrgUnits).where(eq(userOrgUnits.userId, userId)),
    db.select({ positionId: userOrgUnits.positionId }).from(userOrgUnits).where(and(eq(userOrgUnits.userId, userId), isNotNull(userOrgUnits.positionId))),
    db.select({ folderId: folderShares.folderId, targetType: folderShares.targetType, targetId: folderShares.targetId }).from(folderShares).where(eq(folderShares.organizationId, orgId)),
    db.select({ id: folders.id, parentId: folders.parentId }).from(folders).where(eq(folders.organizationId, orgId)),
  ]);

  const unitChildMap = new Map<string, string[]>();
  for (const u of unitRows) {
    if (u.parentId) {
      if (!unitChildMap.has(u.parentId)) unitChildMap.set(u.parentId, []);
      unitChildMap.get(u.parentId)!.push(u.id);
    }
  }

  const sharesMap = new Map<string, ShareEntry[]>();
  for (const s of shareRows) {
    if (!sharesMap.has(s.folderId)) sharesMap.set(s.folderId, []);
    sharesMap.get(s.folderId)!.push({ targetType: s.targetType, targetId: s.targetId });
  }

  const folderParentMap = new Map<string, string | null>();
  for (const f of folderRows) {
    folderParentMap.set(f.id, f.parentId ?? null);
  }

  return {
    userId,
    orgId,
    userUnitSet: new Set(userUnitRows.map((r) => r.orgUnitId)),
    userPositionSet: new Set(
      userPositionRows.map((r) => r.positionId).filter((id): id is string => id !== null)
    ),
    unitChildMap,
    sharesMap,
    folderParentMap,
  };
}

// ── Helpers ────────────────────────────────────────────────────────

async function getFolderDepth(folderId: string, orgId: string): Promise<number> {
  const visited = new Set<string>();
  let currentId: string | null = folderId;
  let depth = 0;

  while (currentId !== null) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    depth++;
    if (depth > MAX_DEPTH + 1) break;

    const [row] = await db
      .select({ parentId: folders.parentId })
      .from(folders)
      .where(and(eq(folders.id, currentId), eq(folders.organizationId, orgId)))
      .limit(1);

    if (!row) break;
    currentId = row.parentId ?? null;
  }

  return depth;
}

// ── Read actions ───────────────────────────────────────────────────

export async function getFolderContents(folderId?: string): Promise<ActionResult<FolderContents>> {
  try {
    await requireModule("files");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const perms = await getMyPermissions();
    const canManage = perms.includes("*") || perms.includes("files:manage");

    // Pre-load access data once (managers: sharesSet for indicator; non-managers: full ctx)
    let viewCtx: ViewContext | null = null;
    let sharesSet: Set<string> | null = null;
    if (canManage) {
      const rows = await db
        .selectDistinct({ folderId: folderShares.folderId })
        .from(folderShares)
        .where(eq(folderShares.organizationId, orgId));
      sharesSet = new Set(rows.map((r) => r.folderId));
    } else {
      viewCtx = await buildViewContext(session.user.id, orgId);
    }

    if (folderId) {
      const [folder] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
        .limit(1);
      if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

      if (viewCtx && !canViewFolder(folderId, viewCtx)) {
        return { ok: false, error: "Хандах эрхгүй." };
      }
    }

    const rawFolders = await db
      .select({
        id: folders.id,
        name: folders.name,
        createdAt: folders.createdAt,
        createdBy: folders.createdBy,
      })
      .from(folders)
      .where(
        folderId
          ? and(eq(folders.organizationId, orgId), eq(folders.parentId, folderId))
          : and(eq(folders.organizationId, orgId), isNull(folders.parentId))
      )
      .orderBy(folders.name);

    // Apply visibility filter (non-managers) or hasShares indicator (managers) — all in-memory
    const visibleFolders: FolderItem[] = [];
    for (const f of rawFolders) {
      if (viewCtx) {
        if (!canViewFolder(f.id, viewCtx)) continue;
        visibleFolders.push({ ...f, hasShares: false, ownerName: null, ownerAvatarUrl: null, ownerInitial: null });
      } else {
        visibleFolders.push({ ...f, hasShares: sharesSet?.has(f.id) ?? false, ownerName: null, ownerAvatarUrl: null, ownerInitial: null });
      }
    }

    // Enrich folders with share target names for manager view
    if (canManage) {
      const folderIdsWithShares = visibleFolders.filter((f) => f.hasShares).map((f) => f.id);
      if (folderIdsWithShares.length > 0) {
        const shareDetailRows = await db
          .select({
            folderId: folderShares.folderId,
            targetType: folderShares.targetType,
            targetId: folderShares.targetId,
          })
          .from(folderShares)
          .where(and(eq(folderShares.organizationId, orgId), inArray(folderShares.folderId, folderIdsWithShares)));

        const unitTargetIds = [...new Set(shareDetailRows.filter((s) => s.targetType === "unit").map((s) => s.targetId))];
        const positionTargetIds = [...new Set(shareDetailRows.filter((s) => s.targetType === "position").map((s) => s.targetId))];
        const userTargetIds = [...new Set(shareDetailRows.filter((s) => s.targetType === "user").map((s) => s.targetId))];

        const [unitNameRows, positionNameRows, userNameRows] = await Promise.all([
          unitTargetIds.length > 0 ? db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).where(inArray(orgUnits.id, unitTargetIds)) : Promise.resolve([]),
          positionTargetIds.length > 0 ? db.select({ id: positions.id, name: positions.name }).from(positions).where(inArray(positions.id, positionTargetIds)) : Promise.resolve([]),
          userTargetIds.length > 0 ? db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName }).from(users).where(inArray(users.id, userTargetIds)) : Promise.resolve([]),
        ]);

        const unitNameMap = new Map(unitNameRows.map((r) => [r.id, r.name]));
        const positionNameMap = new Map(positionNameRows.map((r) => [r.id, r.name]));
        const userNameMap = new Map(userNameRows.map((r) => [r.id, `${r.lastName} ${r.firstName}`.trim()]));

        const sharesByFolder = new Map<string, Array<{ targetType: string; targetId: string }>>();
        for (const s of shareDetailRows) {
          if (!sharesByFolder.has(s.folderId)) sharesByFolder.set(s.folderId, []);
          sharesByFolder.get(s.folderId)!.push(s);
        }

        for (const folder of visibleFolders) {
          if (!folder.hasShares) continue;
          const shares = sharesByFolder.get(folder.id) ?? [];

          const unitLabels = shares.filter((s) => s.targetType === "unit").map((s) => unitNameMap.get(s.targetId) ?? "Нэгж");
          const positionLabels = shares.filter((s) => s.targetType === "position").map((s) => positionNameMap.get(s.targetId) ?? "Тушаал");
          const userShares = shares.filter((s) => s.targetType === "user");
          const userLabels = userShares.map((s) => userNameMap.get(s.targetId) ?? "Хэрэглэгч");

          const compactParts: string[] = [...unitLabels, ...positionLabels];
          if (userShares.length === 1) compactParts.push(userLabels[0]);
          else if (userShares.length > 1) compactParts.push(`${userShares.length} хүн`);

          folder.shareLabel =
            compactParts.length <= 2
              ? compactParts.join(", ")
              : `${compactParts.slice(0, 2).join(", ")}, +${compactParts.length - 2}`;

          folder.shareTooltip = [...unitLabels, ...positionLabels, ...userLabels].join(", ");
        }
      }
    }

    const rawFiles = folderId
      ? await db
          .select({
            id: repositoryFiles.id,
            name: repositoryFiles.name,
            fileType: repositoryFiles.fileType,
            fileSize: repositoryFiles.fileSize,
            createdAt: repositoryFiles.createdAt,
            uploadedBy: repositoryFiles.uploadedBy,
          })
          .from(repositoryFiles)
          .where(
            and(
              eq(repositoryFiles.folderId, folderId),
              eq(repositoryFiles.organizationId, orgId)
            )
          )
          .orderBy(repositoryFiles.name)
      : [];

    // Batch-fetch owner info for all folders + files (no N+1)
    const ownerIds = new Set<string>();
    for (const f of visibleFolders) { if (f.createdBy) ownerIds.add(f.createdBy); }
    for (const f of rawFiles) { if (f.uploadedBy) ownerIds.add(f.uploadedBy); }

    const ownerMap = new Map<string, { name: string | null; avatarUrl: string | null; initial: string }>();
    if (ownerIds.size > 0) {
      const ownerRows = await db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, avatarUrl: users.avatarUrl })
        .from(users)
        .where(inArray(users.id, [...ownerIds]));
      for (const r of ownerRows) {
        const firstName = r.firstName?.trim() ?? "";
        const lastName = r.lastName?.trim() ?? "";
        ownerMap.set(r.id, {
          name: firstName ? formatShortName(lastName, firstName) : (lastName || null),
          avatarUrl: r.avatarUrl ?? null,
          initial: (firstName.charAt(0) || lastName.charAt(0) || "?").toUpperCase(),
        });
      }
    }

    const files: FileItem[] = rawFiles.map((f) => {
      const owner = f.uploadedBy ? ownerMap.get(f.uploadedBy) : undefined;
      return {
        ...f,
        ownerName: owner?.name ?? null,
        ownerAvatarUrl: owner?.avatarUrl ?? null,
        ownerInitial: owner?.initial ?? null,
      };
    });

    for (const f of visibleFolders) {
      const owner = f.createdBy ? ownerMap.get(f.createdBy) : undefined;
      f.ownerName = owner?.name ?? null;
      f.ownerAvatarUrl = owner?.avatarUrl ?? null;
      f.ownerInitial = owner?.initial ?? null;
    }

    return { ok: true, data: { folders: visibleFolders, files } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Файлын сан ачаалахад алдаа гарлаа." };
  }
}

export async function getFolderPath(folderId: string): Promise<BreadcrumbItem[]> {
  try {
    await requireModule("files");
    const orgId = await getSessionOrgId();
    const path: BreadcrumbItem[] = [];
    const visited = new Set<string>();
    let currentId: string | null = folderId;

    while (currentId) {
      if (visited.has(currentId)) break;
      visited.add(currentId);

      const [row] = await db
        .select({ id: folders.id, name: folders.name, parentId: folders.parentId })
        .from(folders)
        .where(and(eq(folders.id, currentId), eq(folders.organizationId, orgId)))
        .limit(1);

      if (!row) break;
      path.unshift({ id: row.id, name: row.name });
      currentId = row.parentId ?? null;
    }

    return [{ id: null, name: "Нүүр" }, ...path];
  } catch {
    return [{ id: null, name: "Нүүр" }];
  }
}

export async function getFolderShares(folderId: string): Promise<FolderShareItem[]> {
  try {
    await requireModule("files");
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    // Only managers can see targeting config
    const perms = await getMyPermissions();
    const canManage = perms.includes("*") || perms.includes("files:manage");
    if (!canManage) return [];

    const [folder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return [];

    const rows = await db
      .select({ targetType: folderShares.targetType, targetId: folderShares.targetId })
      .from(folderShares)
      .where(and(eq(folderShares.folderId, folderId), eq(folderShares.organizationId, orgId)));

    return rows as FolderShareItem[];
  } catch {
    return [];
  }
}

export async function getFolderFormData(): Promise<FolderFormData> {
  try {
    await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const [unitRows, positionRows, userRows] = await Promise.all([
      db
        .select({ id: orgUnits.id, name: orgUnits.name })
        .from(orgUnits)
        .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
        .orderBy(orgUnits.name),
      db
        .select({ id: positions.id, name: positions.name })
        .from(positions)
        .where(eq(positions.organizationId, orgId))
        .orderBy(positions.name),
      db
        .select({
          id: users.id,
          label: sql<string>`${users.lastName} || '.' || ${users.firstName}`,
        })
        .from(users)
        .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
        .orderBy(users.lastName, users.firstName),
    ]);

    return {
      units: unitRows,
      positions: positionRows,
      users: userRows as { id: string; label: string }[],
    };
  } catch {
    return { units: [], positions: [], users: [] };
  }
}

// ── Folder mutations ───────────────────────────────────────────────

export async function createFolder(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = createFolderSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу байна.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { name, parentId } = parsed.data;

    if (parentId) {
      const [parent] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.id, parentId), eq(folders.organizationId, orgId)))
        .limit(1);
      if (!parent) return { ok: false, error: "Эцэг хавтас олдсонгүй." };

      const depth = await getFolderDepth(parentId, orgId);
      if (depth >= MAX_DEPTH) {
        return {
          ok: false,
          error: `Хавтасын гүн хамгийн ихдээ ${MAX_DEPTH} түвшин байна. Энэ хавтас дотор дэд хавтас үүсгэх боломжгүй.`,
        };
      }
    }

    const [created] = await db
      .insert(folders)
      .values({ organizationId: orgId, parentId: parentId ?? null, name, createdBy: session.user.id })
      .returning({ id: folders.id });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "folder.created",
      targetType: "folder",
      targetId: created.id,
      targetLabel: name,
      summary: `"${name}" хавтас үүслээ.`,
    });

    revalidatePath("/files");
    return { ok: true, data: { id: created.id } };
  } catch {
    return { ok: false, error: "Хавтас үүсгэхэд алдаа гарлаа." };
  }
}

export async function renameFolder(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = renameFolderSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу байна.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { id, name } = parsed.data;

    const [folder] = await db
      .select({ id: folders.id, createdBy: folders.createdBy })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: folder.createdBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн хавтас үүсгэсэн хүн эсвэл файлын сангийн админ нэр солих боломжтой." };

    await db
      .update(folders)
      .set({ name, updatedAt: new Date() })
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)));

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хавтасын нэр солиход алдаа гарлаа." };
  }
}

export async function deleteFolder(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const [folder] = await db
      .select({ id: folders.id, name: folders.name, createdBy: folders.createdBy })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: folder.createdBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн хавтас үүсгэсэн хүн эсвэл файлын сангийн админ устгах боломжтой." };

    const [{ subfCount }] = await db
      .select({ subfCount: count() })
      .from(folders)
      .where(and(eq(folders.parentId, id), eq(folders.organizationId, orgId)));

    if (Number(subfCount) > 0) {
      return { ok: false, error: "Эхлээд доторх дэд хавтасуудыг устгана уу." };
    }

    const [{ fileCount }] = await db
      .select({ fileCount: count() })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.folderId, id), eq(repositoryFiles.organizationId, orgId)));

    if (Number(fileCount) > 0) {
      return { ok: false, error: "Эхлээд доторх файлуудыг устгана уу." };
    }

    await db.delete(folders).where(and(eq(folders.id, id), eq(folders.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "folder.deleted",
      targetType: "folder",
      targetId: id,
      targetLabel: folder.name,
      summary: `"${folder.name}" хавтас устлаа.`,
    });

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хавтас устгахад алдаа гарлаа." };
  }
}

export async function setFolderShares(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = setFolderSharesSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу байна.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { folderId, targets } = parsed.data;

    const [folder] = await db
      .select({ id: folders.id, name: folders.name, createdBy: folders.createdBy })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: folder.createdBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн хавтас үүсгэсэн хүн эсвэл файлын сангийн админ хандалт тохируулах боломжтой." };

    // Validate that each targetId belongs to this org
    for (const target of targets) {
      if (target.targetType === "user") {
        const [row] = await db.select({ id: users.id }).from(users)
          .where(and(eq(users.id, target.targetId), eq(users.organizationId, orgId))).limit(1);
        if (!row) return { ok: false, error: "Хандалтын хүлээн авагч энэ байгууллагад харьяалагдахгүй байна." };
      } else if (target.targetType === "unit") {
        const [row] = await db.select({ id: orgUnits.id }).from(orgUnits)
          .where(and(eq(orgUnits.id, target.targetId), eq(orgUnits.organizationId, orgId))).limit(1);
        if (!row) return { ok: false, error: "Хандалтын нэгж энэ байгууллагад харьяалагдахгүй байна." };
      } else if (target.targetType === "position") {
        const [row] = await db.select({ id: positions.id }).from(positions)
          .where(and(eq(positions.id, target.targetId), eq(positions.organizationId, orgId))).limit(1);
        if (!row) return { ok: false, error: "Хандалтын албан тушаал энэ байгууллагад харьяалагдахгүй байна." };
      }
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(folderShares)
        .where(and(eq(folderShares.folderId, folderId), eq(folderShares.organizationId, orgId)));

      if (targets.length > 0) {
        await tx.insert(folderShares).values(
          targets.map((t) => ({
            folderId,
            organizationId: orgId,
            targetType: t.targetType,
            targetId: t.targetId,
          }))
        ).onConflictDoNothing();
      }
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "folder.shares_updated",
      targetType: "folder",
      targetId: folderId,
      targetLabel: folder.name,
      summary: `"${folder.name}" хавтасын targeting шинэчлэгдлээ. (${targets.length} target)`,
    });

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хавтасын хандалт тохируулахад алдаа гарлаа." };
  }
}

// ── File mutations ─────────────────────────────────────────────────

/**
 * D-18 / FILE-001: файлыг `/api/uploads?module=repository` (stream, 50MB, magic bytes) хуулсны
 * дараа хавтаст бүртгэнэ. Клиентийн URL-д итгэхгүй: энэ байгууллагын `repository/{orgId}` хавтаст
 * серверийн хадгалсан, өөр бичлэгт холбогдоогүй файл байх ёстой; хэмжээ/MIME-ийг серверээс авна.
 */
export async function registerRepositoryFile(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = registerRepositoryFileSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { folderId, fileUrl } = parsed.data;

    const owned = parseOwnedUploadUrl(fileUrl, { module: "repository", orgId, allowedTypes: UPLOAD_PRESETS.repository });
    if (!owned) return { ok: false, error: "Файл олдсонгүй." };

    const [referenced] = await db
      .select({ id: repositoryFiles.id })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.organizationId, orgId), eq(repositoryFiles.fileUrl, fileUrl)))
      .limit(1);
    if (referenced) return { ok: false, error: "Файл аль хэдийн бүртгэгдсэн байна." };

    const stat = await privateStorage.stat(owned.key);
    if (!stat) return { ok: false, error: "Файл олдсонгүй." };

    // Бүртгэл амжилтгүй бол дөнгөж хуулсан (холбогдоогүй) файлыг устгана.
    const discard = (error: string): ActionResult<{ id: string }> => {
      void privateStorage.deleteFile(owned.key).then(() => forgetUpload(orgId, fileUrl)).catch(() => {});
      return { ok: false, error };
    };

    const [folder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return discard("Хавтас олдсонгүй.");

    const safeName = sanitizeRepositoryFileName(parsed.data.fileName);

    const extensionError = checkUploadExtension(safeName);
    if (extensionError) return discard(extensionError);
    // Харуулах нэрийн өргөтгөл хадгалсан файлын төрөлтэй таарах ёстой.
    if (typeByExtension(fileExtension(safeName))?.ext !== owned.ext) {
      return discard("Файлын нэр болон төрөл таарахгүй байна.");
    }
    const check = { file: { mime: owned.mime, size: stat.size } };

    // FILE-003 / Q-27: ижил нэр байвал дарж бичихгүй (өөр хүний файлыг устгах замыг хаана) —
    // «нэр (2).ext» болгоно. Хавтсаар advisory lock авч нэр сонгох + оруулахыг нэг tx-д хийнэ
    // (зэрэг хуулалт ижил нэр авахгүй).
    const { id: resultId, name: finalName } = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"repo-folder:" + folderId})::bigint)`);
      const taken = await tx
        .select({ name: repositoryFiles.name })
        .from(repositoryFiles)
        .where(and(eq(repositoryFiles.folderId, folderId), eq(repositoryFiles.organizationId, orgId)));
      const name = uniqueRepositoryName(safeName, new Set(taken.map((t) => t.name)));
      const [created] = await tx
        .insert(repositoryFiles)
        .values({
          organizationId: orgId,
          folderId,
          name,
          fileUrl,
          fileType: check.file.mime,
          fileSize: check.file.size,
          uploadedBy: session.user.id,
        })
        .returning({ id: repositoryFiles.id });
      await attachUploads(tx, orgId, { type: "repository_file", id: created.id }, { urls: [fileUrl] });
      return { id: created.id, name };
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "file.uploaded",
      targetType: "repository_file",
      targetId: resultId,
      targetLabel: finalName,
      summary: finalName === safeName
        ? `"${finalName}" файл хуулагдлаа.`
        : `"${safeName}" нэртэй файл байсан тул "${finalName}" нэрээр хуулагдлаа.`,
    });

    revalidatePath("/files");
    return { ok: true, data: { id: resultId } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

export async function renameFile(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = renameFileSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу байна.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { id, name } = parsed.data;

    const [file] = await db
      .select({ id: repositoryFiles.id, uploadedBy: repositoryFiles.uploadedBy })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)))
      .limit(1);
    if (!file) return { ok: false, error: "Файл олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: file.uploadedBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн файл хуулсан хүн эсвэл файлын сангийн админ нэр солих боломжтой." };

    await db
      .update(repositoryFiles)
      .set({ name, updatedAt: new Date() })
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)));

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файлын нэр солиход алдаа гарлаа." };
  }
}

// ── Internal: recursive folder contents collector ──────────────────

async function collectFolderContentsRecursively(
  rootId: string,
  orgId: string
): Promise<{ folderIds: string[]; fileUrls: string[]; fileCount: number }> {
  const [allFolders, allFiles] = await Promise.all([
    db.select({ id: folders.id, parentId: folders.parentId }).from(folders).where(eq(folders.organizationId, orgId)),
    db.select({ folderId: repositoryFiles.folderId, fileUrl: repositoryFiles.fileUrl }).from(repositoryFiles).where(eq(repositoryFiles.organizationId, orgId)),
  ]);

  const childMap = new Map<string, string[]>();
  for (const f of allFolders) {
    if (f.parentId) {
      if (!childMap.has(f.parentId)) childMap.set(f.parentId, []);
      childMap.get(f.parentId)!.push(f.id);
    }
  }

  const filesByFolder = new Map<string, string[]>();
  for (const f of allFiles) {
    if (!filesByFolder.has(f.folderId)) filesByFolder.set(f.folderId, []);
    filesByFolder.get(f.folderId)!.push(f.fileUrl);
  }

  const folderIds: string[] = [];
  const fileUrls: string[] = [];
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    folderIds.push(id);
    for (const child of childMap.get(id) ?? []) queue.push(child);
    for (const url of filesByFolder.get(id) ?? []) fileUrls.push(url);
  }

  return { folderIds, fileUrls, fileCount: fileUrls.length };
}

export async function deleteRepositoryFile(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const [file] = await db
      .select({ fileUrl: repositoryFiles.fileUrl, name: repositoryFiles.name, uploadedBy: repositoryFiles.uploadedBy })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)))
      .limit(1);
    if (!file) return { ok: false, error: "Файл олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: file.uploadedBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн файл хуулсан хүн эсвэл файлын сангийн админ устгах боломжтой." };

    const expectedPrefix = `/uploads/repository/${orgId}/`;
    if (!file.fileUrl.startsWith(expectedPrefix)) {
      return { ok: false, error: "Файлын зам буруу байна." };
    }

    await db
      .delete(repositoryFiles)
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)));

    void privateStorage.deleteFile(file.fileUrl.replace("/uploads/", "")).then(() => forgetUpload(orgId, file.fileUrl)).catch(() => {});

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "file.deleted",
      targetType: "repository_file",
      targetId: id,
      targetLabel: file.name,
      summary: `"${file.name}" файл устлаа.`,
    });

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}

// ── New Phase 3 actions ────────────────────────────────────────────

/** Returns file + folder count inside folderId (recursively), for cascade-delete confirm. */
export async function countFolderContentsRecursive(
  id: string
): Promise<ActionResult<FolderContentsCount>> {
  try {
    await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const [folder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

    const { folderIds, fileCount } = await collectFolderContentsRecursively(id, orgId);
    return {
      ok: true,
      data: {
        // folderIds includes the root; folderCount = descendants only
        folderCount: folderIds.length - 1,
        fileCount,
      },
    };
  } catch {
    return { ok: false, error: "Тоо гаргахад алдаа гарлаа." };
  }
}

/** Cascade-deletes folderId + all descendants + all their files from DB and storage. */
export async function deleteFolderCascade(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const [folder] = await db
      .select({ id: folders.id, name: folders.name, createdBy: folders.createdBy })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: folder.createdBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн хавтас үүсгэсэн хүн эсвэл файлын сангийн админ устгах боломжтой." };

    const { folderIds, fileUrls, fileCount } = await collectFolderContentsRecursively(id, orgId);

    await db.transaction(async (tx) => {
      // Delete all files in the subtree (collect URLs was done above)
      if (folderIds.length > 0) {
        await tx
          .delete(repositoryFiles)
          .where(and(inArray(repositoryFiles.folderId, folderIds), eq(repositoryFiles.organizationId, orgId)));
        await tx
          .delete(folders)
          .where(and(inArray(folders.id, folderIds), eq(folders.organizationId, orgId)));
      }
    });

    // Fire-and-forget: clean up storage
    const expectedPrefix = `repository/${orgId}/`;
    for (const url of fileUrls) {
      const key = url.replace("/uploads/", "");
      if (key.startsWith(expectedPrefix)) {
        void privateStorage.deleteFile(key).then(() => forgetUpload(orgId, url)).catch(() => {});
      }
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "folder.cascade_deleted",
      targetType: "folder",
      targetId: id,
      targetLabel: folder.name,
      summary: `"${folder.name}" хавтас + ${folderIds.length - 1} дэд хавтас + ${fileCount} файл устлаа.`,
    });

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хавтас устгахад алдаа гарлаа." };
  }
}

/** Returns all folders in the org (flat list) for the move dialog. files:manage required. */
export async function getFolderTree(): Promise<ActionResult<FolderTreeNode[]>> {
  try {
    await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({ id: folders.id, name: folders.name, parentId: folders.parentId })
      .from(folders)
      .where(eq(folders.organizationId, orgId))
      .orderBy(folders.name);

    return { ok: true, data: rows.map((r) => ({ ...r, parentId: r.parentId ?? null })) };
  } catch {
    return { ok: false, error: "Хавтасны мод ачаалахад алдаа гарлаа." };
  }
}

/** Moves a folder to a new parent (or root). Checks cycle and 3-level depth limit. */
export async function moveFolder(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = moveFolderSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { folderId, newParentId } = parsed.data;

    if (folderId === newParentId) {
      return { ok: false, error: "Хавтасыг өөр рүүгээ зөөх боломжгүй." };
    }

    const [folder] = await db
      .select({ id: folders.id, name: folders.name, parentId: folders.parentId, createdBy: folders.createdBy })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: folder.createdBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн хавтас үүсгэсэн хүн эсвэл файлын сангийн админ зөөх боломжтой." };

    if (newParentId === folder.parentId) {
      return { ok: false, error: "Хавтас аль хэдийн энэ байршилд байна." };
    }

    // Load all folders for in-memory cycle + depth checks
    const allFolders = await db
      .select({ id: folders.id, parentId: folders.parentId })
      .from(folders)
      .where(eq(folders.organizationId, orgId));

    const childMap = new Map<string, string[]>();
    const parentMap = new Map<string, string | null>();
    for (const f of allFolders) {
      parentMap.set(f.id, f.parentId ?? null);
      if (f.parentId) {
        if (!childMap.has(f.parentId)) childMap.set(f.parentId, []);
        childMap.get(f.parentId)!.push(f.id);
      }
    }

    // Cycle guard: newParentId must not be folderId or any of its descendants
    if (newParentId) {
      const subtree = new Set<string>();
      const q = [folderId];
      while (q.length > 0) {
        const id = q.shift()!;
        subtree.add(id);
        for (const child of childMap.get(id) ?? []) q.push(child);
      }
      if (subtree.has(newParentId)) {
        return { ok: false, error: "Хавтасыг өөрийн дэд хавтас руу зөөх боломжгүй." };
      }
    }

    // Depth check: max depth of folderId's subtree
    function maxSubtreeDepth(id: string): number {
      let max = 0;
      function dfs(cur: string, d: number) {
        if (d > max) max = d;
        for (const child of childMap.get(cur) ?? []) dfs(child, d + 1);
      }
      dfs(id, 0);
      return max;
    }

    function depthFromRoot(id: string | null): number {
      let depth = 0;
      let cur: string | null = id;
      const visited = new Set<string>();
      while (cur) {
        if (visited.has(cur)) break;
        visited.add(cur);
        depth++;
        cur = parentMap.get(cur) ?? null;
      }
      return depth;
    }

    const newDepthOfFolder = newParentId ? depthFromRoot(newParentId) + 1 : 1;
    const maxFinalDepth = newDepthOfFolder + maxSubtreeDepth(folderId);

    if (maxFinalDepth > MAX_DEPTH) {
      return {
        ok: false,
        error: `Зөөсний дараа хавтасын гүн ${MAX_DEPTH} түвшнээс хэтэрнэ. Өөр байршил сонгоно уу.`,
      };
    }

    if (newParentId) {
      const [targetFolder] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.id, newParentId), eq(folders.organizationId, orgId)))
        .limit(1);
      if (!targetFolder) return { ok: false, error: "Зорилтот хавтас олдсонгүй." };
    }

    await db
      .update(folders)
      .set({ parentId: newParentId, updatedAt: new Date() })
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "folder.moved",
      targetType: "folder",
      targetId: folderId,
      targetLabel: folder.name,
      summary: `"${folder.name}" хавтас зөөгдлөө.`,
    });

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хавтас зөөхөд алдаа гарлаа." };
  }
}

/** Moves a file to a different folder. */
export async function moveFile(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const parsed = moveFileSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { fileId, newFolderId } = parsed.data;

    const [file] = await db
      .select({ id: repositoryFiles.id, name: repositoryFiles.name, folderId: repositoryFiles.folderId, uploadedBy: repositoryFiles.uploadedBy })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.id, fileId), eq(repositoryFiles.organizationId, orgId)))
      .limit(1);
    if (!file) return { ok: false, error: "Файл олдсонгүй." };
    if (!canModifyRepositoryItem({ ownerId: file.uploadedBy, sessionUserId: session.user.id, isAdmin: await hasFilesAdmin() })) return { ok: false, error: "Зөвхөн файл хуулсан хүн эсвэл файлын сангийн админ зөөх боломжтой." };

    if (file.folderId === newFolderId) {
      return { ok: false, error: "Файл аль хэдийн энэ хавтаст байна." };
    }

    const [targetFolder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, newFolderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!targetFolder) return { ok: false, error: "Зорилтот хавтас олдсонгүй." };

    await db
      .update(repositoryFiles)
      .set({ folderId: newFolderId, updatedAt: new Date() })
      .where(and(eq(repositoryFiles.id, fileId), eq(repositoryFiles.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "file.moved",
      targetType: "repository_file",
      targetId: fileId,
      targetLabel: file.name,
      summary: `"${file.name}" файл зөөгдлөө.`,
    });

    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл зөөхөд алдаа гарлаа." };
  }
}

/** Searches files and folders by name within the current org (permission-filtered for non-managers). */
export async function searchFiles(query: string): Promise<ActionResult<SearchResult[]>> {
  try {
    await requireModule("files");
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    const q = query.trim();
    if (!q || q.length < 1) return { ok: true, data: [] };

    const perms = await getMyPermissions();
    const canManage = perms.includes("*") || perms.includes("files:manage");

    const likePattern = `%${q}%`;

    const [matchedFolders, matchedFiles, allFolders] = await Promise.all([
      db.select({ id: folders.id, name: folders.name, parentId: folders.parentId, createdAt: folders.createdAt })
        .from(folders)
        .where(and(eq(folders.organizationId, orgId), ilike(folders.name, likePattern))),
      db.select({
          id: repositoryFiles.id,
          name: repositoryFiles.name,
          folderId: repositoryFiles.folderId,
          fileType: repositoryFiles.fileType,
          fileSize: repositoryFiles.fileSize,
          createdAt: repositoryFiles.createdAt,
        })
        .from(repositoryFiles)
        .where(and(eq(repositoryFiles.organizationId, orgId), ilike(repositoryFiles.name, likePattern))),
      db.select({ id: folders.id, name: folders.name, parentId: folders.parentId })
        .from(folders)
        .where(eq(folders.organizationId, orgId)),
    ]);

    // Build parent map + name map for breadcrumb construction
    const folderNameMap = new Map<string, string>();
    const folderParentMap = new Map<string, string | null>();
    for (const f of allFolders) {
      folderNameMap.set(f.id, f.name);
      folderParentMap.set(f.id, f.parentId ?? null);
    }

    function buildLocationLabel(folderId: string | null): string {
      if (!folderId) return "Нүүр";
      const parts: string[] = [];
      let cur: string | null = folderId;
      const visited = new Set<string>();
      while (cur) {
        if (visited.has(cur)) break;
        visited.add(cur);
        parts.unshift(folderNameMap.get(cur) ?? "");
        cur = folderParentMap.get(cur) ?? null;
      }
      return parts.length > 0 ? parts.join(" / ") : "Нүүр";
    }

    let viewCtx: ViewContext | null = null;
    if (!canManage) {
      viewCtx = await buildViewContext(session.user.id, orgId);
    }

    const results: SearchResult[] = [];

    for (const f of matchedFolders) {
      if (viewCtx && !canViewFolder(f.id, viewCtx)) continue;
      results.push({
        type: "folder",
        id: f.id,
        name: f.name,
        parentFolderId: f.parentId ?? null,
        locationLabel: buildLocationLabel(f.parentId ?? null),
        createdAt: f.createdAt,
      });
    }

    for (const f of matchedFiles) {
      if (viewCtx && !canViewFolder(f.folderId, viewCtx)) continue;
      results.push({
        type: "file",
        id: f.id,
        name: f.name,
        parentFolderId: f.folderId,
        locationLabel: buildLocationLabel(f.folderId),
        createdAt: f.createdAt,
        fileType: f.fileType,
        fileSize: f.fileSize,
      });
    }

    // Sort: folders first, then files; alphabetically within each group
    results.sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return { ok: true, data: results };
  } catch {
    return { ok: false, error: "Хайлт хийхэд алдаа гарлаа." };
  }
}

// ── FILE-002 / Q-27 / D-17: эзэмшил шилжүүлэх (files:admin) ─────────────

export type TransferCandidate = { id: string; label: string };

/** Шинэ эзэмшигч болох боломжтой хүмүүс: файлын сангийн эрх (files:manage / files:admin)-тэй идэвхтэй ажилтан. */
export async function getTransferCandidates(): Promise<ActionResult<TransferCandidate[]>> {
  try {
    await requirePermission("files:admin");
    const orgId = await getSessionOrgId();
    // RLS: user_roles/role_permissions нь RLS хүснэгт — withOrg дотор уншина
    const rows = await withOrg(orgId, (tx) => tx
      .selectDistinct({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(permissions.key, ["files:manage", "files:admin"]),
      )));
    return {
      ok: true,
      data: rows
        .map((r) => ({ id: r.id, label: `${r.lastName} ${r.firstName}`.trim() }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Жагсаалт татахад алдаа гарлаа." };
  }
}

export async function transferRepositoryOwnership(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:admin");
    const orgId = await getSessionOrgId();
    const parsed = transferOwnershipSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const { kind, id, newOwnerId } = parsed.data;

    const candidates = await getTransferCandidates();
    if (!candidates.ok || !candidates.data.some((c) => c.id === newOwnerId)) {
      return { ok: false, error: "Шинэ эзэмшигч файлын сангийн эрхтэй идэвхтэй ажилтан байх ёстой." };
    }

    let label: string;
    let previousOwner: string | null;
    if (kind === "folder") {
      const [row] = await db.select({ name: folders.name, owner: folders.createdBy }).from(folders)
        .where(and(eq(folders.id, id), eq(folders.organizationId, orgId))).limit(1);
      if (!row) return { ok: false, error: "Хавтас олдсонгүй." };
      label = row.name; previousOwner = row.owner;
      await db.update(folders).set({ createdBy: newOwnerId, updatedAt: new Date() })
        .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)));
    } else {
      const [row] = await db.select({ name: repositoryFiles.name, owner: repositoryFiles.uploadedBy }).from(repositoryFiles)
        .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId))).limit(1);
      if (!row) return { ok: false, error: "Файл олдсонгүй." };
      label = row.name; previousOwner = row.owner;
      await db.update(repositoryFiles).set({ uploadedBy: newOwnerId, updatedAt: new Date() })
        .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)));
    }

    const newOwnerLabel = candidates.data.find((c) => c.id === newOwnerId)?.label ?? "";
    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         kind === "folder" ? "folder.ownership_transferred" : "file.ownership_transferred",
      targetType:     kind === "folder" ? "folder" : "repository_file",
      targetId:       id,
      targetLabel:    label,
      summary:        `"${label}" ${kind === "folder" ? "хавтас" : "файл"}-ын эзэмшил ${newOwnerLabel}-д шилжлээ.`,
      metadata:       { previousOwnerId: previousOwner, newOwnerId },
    });
    if (newOwnerId !== session.user.id) {
      void notify({
        organizationId: orgId,
        userId:         newOwnerId,
        actorId:        session.user.id,
        type:           "file_ownership",
        title:          "Файлын сангийн эзэмшил шилжлээ",
        body:           (actorLabel) => `${actorLabel}: "${label}" ${kind === "folder" ? "хавтас" : "файл"}-ыг танд шилжүүллээ.`,
        link:           "/files",
      });
    }
    revalidatePath("/files");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Эзэмшил шилжүүлэхэд алдаа гарлаа." };
  }
}
