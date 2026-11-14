export interface UploadResult {
  /** Public URL to serve the file */
  url: string;
  /** Opaque key passed to deleteFile() — don't expose to clients */
  key: string;
}

export interface StorageProvider {
  /**
   * Upload a file to the given folder.
   * @param file    Browser File object (received from FormData) — validate it with `validateUpload` first
   * @param folder  Logical folder name, e.g. "logos" or "chat/<orgId>" ([A-Za-z0-9_-] segments only)
   * @param opts.ext  Server-determined extension (`validateUpload(...).file.ext`), never `file.name`
   */
  uploadFile(file: File, folder: string, opts: { ext: string }): Promise<UploadResult>;

  /**
   * D-18: stream an upload straight to storage with a hard size cap (never buffers the whole body).
   * Throws `UploadTooLargeError` past `maxBytes`; any failure removes the partial file.
   * The caller must still validate `head` (magic bytes) and delete the key if it is rejected.
   */
  uploadStream(
    body: ReadableStream<Uint8Array>,
    folder: string,
    opts: { ext: string; maxBytes: number },
  ): Promise<UploadResult & { size: number; head: Uint8Array }>;

  /**
   * Delete a previously uploaded file by its key.
   * No-op (no error) if the key doesn't exist or escapes the storage root.
   */
  deleteFile(key: string): Promise<void>;

  /** File size if the key exists inside the storage root, else null. */
  stat(key: string): Promise<{ size: number } | null>;
}
