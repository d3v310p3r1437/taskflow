/**
 * LocalStorageProvider — saves files to public/uploads/<folder>/.
 * Swap this out for S3Provider / MinioProvider in index.ts; callers never change.
 */
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { StorageProvider, UploadResult } from "./types";

export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;
  private readonly baseUrl: string;

  constructor(
    baseDir = path.join(process.cwd(), "public", "uploads"),
    baseUrl = "/uploads"
  ) {
    this.baseDir = baseDir;
    this.baseUrl = baseUrl;
  }

  async uploadFile(file: File, folder: string): Promise<UploadResult> {
    const ext = file.name.includes(".") ? file.name.split(".").pop()! : "bin";
    const filename = `${randomUUID()}.${ext}`;
    const dir = path.join(this.baseDir, folder);
    const filePath = path.join(dir, filename);

    try {
      await fs.mkdir(dir, { recursive: true });
      const buffer = Buffer.from(await file.arrayBuffer());
      await fs.writeFile(filePath, buffer);
    } catch (err) {
      // Дуудагч action-ууд алдааг ерөнхий мессежээр ("Файл хуулахад алдаа гарлаа")
      // залгидаг тул бодит шалтгааныг (EACCES г.м) энд лог руу бичиж оношилгоог хялбарчилна.
      console.error(`[storage] uploadFile амжилтгүй (dir=${dir}):`, err);
      throw err;
    }

    const key = `${folder}/${filename}`;
    const url = `${this.baseUrl}/${key}`;
    return { url, key };
  }

  async deleteFile(key: string): Promise<void> {
    const filePath = path.join(this.baseDir, key);
    await fs.unlink(filePath).catch(() => {
      // Silently ignore — file may already be gone
    });
  }
}
