export interface UploadResult {
  /** Public URL to serve the file */
  url: string;
  /** Opaque key passed to deleteFile() — don't expose to clients */
  key: string;
}

export interface StorageProvider {
  /**
   * Upload a file to the given folder.
   * @param file  Browser File object (received from FormData)
   * @param folder  Logical folder name, e.g. "logos"
   */
  uploadFile(file: File, folder: string): Promise<UploadResult>;

  /**
   * Delete a previously uploaded file by its key.
   * No-op (no error) if the key doesn't exist.
   */
  deleteFile(key: string): Promise<void>;
}
