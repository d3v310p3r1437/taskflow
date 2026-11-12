/**
 * Active storage provider for the app.
 * To switch to S3/MinIO: replace LocalStorageProvider with the new class here.
 * Everything else in the codebase imports `storage` or `privateStorage` from this module.
 *
 * storage        → public/uploads/  (avatars, logos — served as Next.js static files)
 * privateStorage → private/uploads/ (all sensitive files — served via /uploads/[...path]/route.ts)
 */
import path from "path";
import { LocalStorageProvider } from "./local";

export const storage = new LocalStorageProvider();
export const privateStorage = new LocalStorageProvider(
  path.join(process.cwd(), "private", "uploads"),
  "/uploads"
);
export type { StorageProvider, UploadResult } from "./types";
export {
  validateUpload, UPLOAD_LIMITS, UPLOAD_PRESETS, sanitizeDisplayName, mimeForStoredExtension,
} from "./validate-upload";
export type { ValidatedUpload, UploadCheck, UploadPolicy } from "./validate-upload";
export {
  parseOwnedUploadUrl, storageKeyFromUrl, UUID_RE, resolveInside, normalizeUploadSegments, safeDownloadName,
} from "./paths";

/** Хувийн файлуудын үндсэн хавтас (`privateStorage`-тай ижил). */
export const PRIVATE_UPLOADS_DIR = path.join(process.cwd(), "private", "uploads");
