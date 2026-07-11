"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { folders, repositoryFiles } from "@/db/schema";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors, type ActionResult } from "./types";
import { createFolderSchema, renameFolderSchema, renameFileSchema } from "@/lib/validators/files";
import { and, eq, isNull, count } from "drizzle-orm";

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

// ── Helpers ────────────────────────────────────────────────────────

/**
 * Returns 1-based depth of folderId within the same org.
 * Uses visited Set to guard against cycles in parent_id chain.
 */
async function getFolderDepth(folderId: string, orgId: string): Promise<number> {
  const visited = new Set<string>();
  let currentId: string | null = folderId;
  let depth = 0;

  while (currentId !== null) {
    if (visited.has(currentId)) break; // cycle guard
    visited.add(currentId);
    depth++;
    if (depth > MAX_DEPTH + 1) break; // safety cap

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
    await requirePermission("files:manage");
    const orgId = await getSessionOrgId();

    if (folderId) {
      const [folder] = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
        .limit(1);
      if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };
    }

    const subfolders = await db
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

    return { ok: true, data: { folders: subfolders, files } };
  } catch (err) {
    if (err instanceof AuthError) throw err; // let guard() redirect to /forbidden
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
      if (visited.has(currentId)) break; // cycle guard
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

    // orgId always from session — never trust client
    const [folder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, folderId), eq(folders.organizationId, orgId)))
      .limit(1);
    if (!folder) return { ok: false, error: "Хавтас олдсонгүй." };

    // Sanitize filename: strip path separators and dotdot sequences
    const rawName = (file.name || "file")
      .replace(/[/\\]/g, "")
      .replace(/\.\./g, "");
    const safeName =
      rawName.replace(/[^\w.\-Ѐ-ӿ᠀-᢯ ]/g, "_").trim() || "file";

    // Block extensions that execute or render as HTML/script in a browser
    const ext = safeName.includes(".") ? safeName.split(".").pop()!.toLowerCase() : "";
    if (BLOCKED_EXTENSIONS.has(ext)) {
      return { ok: false, error: `".${ext}" өргөтгөлтэй файл хуулах боломжгүй.` };
    }

    // Same-name overwrite within same org + same folder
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
      // Delete old physical file; validate prefix before storage delete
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

    // Path traversal protection: only delete from this org's subfolder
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
