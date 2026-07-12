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
