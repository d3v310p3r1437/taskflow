"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { folders, repositoryFiles, folderShares, orgUnits, userOrgUnits, users, positions } from "@/db/schema";
import { requirePermission, requireSession, getMyPermissions, getSessionOrgId, AuthError } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  createFolderSchema,
  renameFolderSchema,
  renameFileSchema,
  setFolderSharesSchema,
  type FolderShareTarget,
} from "@/lib/validators/files";
import { and, eq, isNull, isNotNull, count, sql } from "drizzle-orm";

const MAX_DEPTH = 3;
const MAX_FILE_SIZE = 50 * 1024 * 1024;

// Extensions that can execute or render as HTML/script in a browser when served statically
const BLOCKED_EXTENSIONS = new Set([
  "html", "htm", "svg", "xml", "xhtml",
  "js", "jsx", "ts", "tsx", "mjs", "cjs",
  "php", "py", "rb", "pl", "sh", "bat", "cmd", "ps1", "exe", "dll",
]);

// ── Types ──────────────────────────────────────────────────────────

export type FolderItem = {
  id: string;
  name: string;
  createdAt: Date;
  createdBy: string | null;
  hasShares: boolean;
};

export type FileItem = {
  id: string;
  name: string;
  fileUrl: string;
  fileType: string | null;
  fileSize: number | null;
  createdAt: Date;
  uploadedBy: string | null;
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
        visibleFolders.push({ ...f, hasShares: false });
      } else {
        visibleFolders.push({ ...f, hasShares: sharesSet?.has(f.id) ?? false });
      }
    }

    const files = folderId
      ? await db
          .select({
            id: repositoryFiles.id,
            name: repositoryFiles.name,
            fileUrl: repositoryFiles.fileUrl,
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

    return { ok: true, data: { folders: visibleFolders, files } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Файлын сан ачаалахад алдаа гарлаа." };
  }
}

export async function getFolderPath(folderId: string): Promise<BreadcrumbItem[]> {
  try {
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
    await requirePermission("files:manage");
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
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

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
      .select({ id: folders.id, name: folders.name })
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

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
      .select({ id: folders.id, name: folders.name })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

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

export async function uploadRepositoryFile(formData: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    const folderId = formData.get("folderId") as string | null;

    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };
    if (!folderId) return { ok: false, error: "Хавтас сонгоогүй байна." };
    if (file.size > MAX_FILE_SIZE) {
      return { ok: false, error: "Файлын хэмжээ 50MB-аас хэтрэхгүй байх ёстой." };
    }

    const [folder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

    const rawName = (file.name || "file")
      .replace(/[/\\]/g, "")
      .replace(/\.\./g, "");
    const safeName =
      rawName.replace(/[^\w.\-Ѐ-ӿ᠀-᢯ ]/g, "_").trim() || "file";

    const ext = safeName.includes(".") ? safeName.split(".").pop()!.toLowerCase() : "";
    if (BLOCKED_EXTENSIONS.has(ext)) {
      return { ok: false, error: `".${ext}" өргөтгөлтэй файл хуулах боломжгүй.` };
    }

    const [existing] = await db
      .select({ id: repositoryFiles.id, fileUrl: repositoryFiles.fileUrl })
      .from(repositoryFiles)
      .where(
        and(
          eq(repositoryFiles.folderId, folderId),
          eq(repositoryFiles.organizationId, orgId),
          eq(repositoryFiles.name, safeName)
        )
      )
      .limit(1);

    const { url } = await storage.uploadFile(file, `repository/${orgId}`);
    let resultId: string;

    if (existing) {
      const oldKey = existing.fileUrl.replace("/uploads/", "");
      if (oldKey.startsWith(`repository/${orgId}/`)) {
        void storage.deleteFile(oldKey);
      }

      await db
        .update(repositoryFiles)
        .set({ fileUrl: url, fileType: file.type || null, fileSize: file.size, updatedAt: new Date() })
        .where(and(eq(repositoryFiles.id, existing.id), eq(repositoryFiles.organizationId, orgId)));

      resultId = existing.id;
      void writeAuditLog({
        organizationId: orgId,
        actorUserId: session.user.id,
        actorName: session.user.name ?? null,
        action: "file.overwritten",
        targetType: "repository_file",
        targetId: existing.id,
        targetLabel: safeName,
        summary: `"${safeName}" файл дарж бичигдлаа.`,
      });
    } else {
      const [created] = await db
        .insert(repositoryFiles)
        .values({
          organizationId: orgId,
          folderId,
          name: safeName,
          fileUrl: url,
          fileType: file.type || null,
          fileSize: file.size,
          uploadedBy: session.user.id,
        })
        .returning({ id: repositoryFiles.id });

      resultId = created.id;
      void writeAuditLog({
        organizationId: orgId,
        actorUserId: session.user.id,
        actorName: session.user.name ?? null,
        action: "file.uploaded",
        targetType: "repository_file",
        targetId: created.id,
        targetLabel: safeName,
        summary: `"${safeName}" файл хуулагдлаа.`,
      });
    }

    revalidatePath("/files");
    return { ok: true, data: { id: resultId } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

export async function renameFile(raw: unknown): Promise<ActionResult> {
  try {
    await requirePermission("files:manage");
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
      .select({ id: repositoryFiles.id })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)))
      .limit(1);
    if (!file) return { ok: false, error: "Файл олдсонгүй." };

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

export async function deleteRepositoryFile(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    const [file] = await db
      .select({ fileUrl: repositoryFiles.fileUrl, name: repositoryFiles.name })
      .from(repositoryFiles)
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)))
      .limit(1);
    if (!file) return { ok: false, error: "Файл олдсонгүй." };

    const expectedPrefix = `/uploads/repository/${orgId}/`;
    if (!file.fileUrl.startsWith(expectedPrefix)) {
      return { ok: false, error: "Файлын зам буруу байна." };
    }

    await db
      .delete(repositoryFiles)
      .where(and(eq(repositoryFiles.id, id), eq(repositoryFiles.organizationId, orgId)));

    void storage.deleteFile(file.fileUrl.replace("/uploads/", ""));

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
