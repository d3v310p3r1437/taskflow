/**
 * Active storage provider for the app.
 * To switch to S3/MinIO: replace LocalStorageProvider with the new class here.
 * Everything else in the codebase imports `storage` from this module.
 */
import { LocalStorageProvider } from "./local";

export const storage = new LocalStorageProvider();
export type { StorageProvider, UploadResult } from "./types";
