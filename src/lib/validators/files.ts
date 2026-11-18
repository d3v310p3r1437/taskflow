import { z } from "zod";
import { m } from "./messages";

export const createFolderSchema = z.object({
  name: z.string().min(1, m.required).max(255, m.max(255)),
  parentId: z.string().uuid(m.uuid).nullable().optional(),
});

export const renameFolderSchema = z.object({
  id: z.string().uuid(m.uuid),
  name: z.string().min(1, m.required).max(255, m.max(255)),
});

export const renameFileSchema = z.object({
  id: z.string().uuid(m.uuid),
  name: z.string().min(1, m.required).max(255, m.max(255)),
});

export const FOLDER_SHARE_TARGET_TYPES = ["user", "position", "unit"] as const;
export type FolderShareTargetType = (typeof FOLDER_SHARE_TARGET_TYPES)[number];

export const folderShareTargetSchema = z.object({
  targetType: z.enum(FOLDER_SHARE_TARGET_TYPES),
  targetId: z.string().uuid(m.uuid),
});

export const setFolderSharesSchema = z.object({
  folderId: z.string().uuid(m.uuid),
  targets: z.array(folderShareTargetSchema),
});

export const moveFolderSchema = z.object({
  folderId: z.string().uuid(m.uuid),
  newParentId: z.string().uuid(m.uuid).nullable(),
});

export const moveFileSchema = z.object({
  fileId: z.string().uuid(m.uuid),
  newFolderId: z.string().uuid(m.uuid),
});

export type CreateFolderInput = z.output<typeof createFolderSchema>;
export type RenameFolderInput = z.output<typeof renameFolderSchema>;
export type RenameFileInput = z.output<typeof renameFileSchema>;
export type FolderShareTarget = z.output<typeof folderShareTargetSchema>;
export type SetFolderSharesInput = z.output<typeof setFolderSharesSchema>;
export type MoveFolderInput = z.output<typeof moveFolderSchema>;
export type MoveFileInput = z.output<typeof moveFileSchema>;

/** D-18: `/api/uploads?module=repository`-аар хуулсан файлыг хавтаст бүртгэх. */
export const registerRepositoryFileSchema = z.object({
  folderId: z.string().uuid(m.uuid),
  fileUrl: z.string().min(1, m.required).max(1000, m.max(1000)),
  fileName: z.string().min(1, m.required).max(255, m.max(255)),
});

// FILE-002 / Q-27: эзэмшил шилжүүлэх (зөвхөн files:admin)
export const transferOwnershipSchema = z.object({
  kind:       z.enum(["folder", "file"]),
  id:         z.string().uuid(),
  newOwnerId: z.string().uuid(),
});
export type TransferOwnershipInput = z.output<typeof transferOwnershipSchema>;
