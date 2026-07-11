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

export type CreateFolderInput = z.output<typeof createFolderSchema>;
export type RenameFolderInput = z.output<typeof renameFolderSchema>;
export type RenameFileInput = z.output<typeof renameFileSchema>;
