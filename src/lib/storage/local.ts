/**
 * LocalStorageProvider — saves files to <baseDir>/<folder>/.
 * Swap this out for S3Provider / MinioProvider in index.ts; callers never change.
 *
 * Замын хамгаалалт (HR-001/PLAT-001/QUIZ-006): `folder` нь зөвхөн [A-Za-z0-9_-] сегментүүд,
 * өргөтгөл нь серверийн тодорхойлсон утга, `deleteFile`/`stat` нь baseDir-ээс гадагш гарахгүй.
 */
import fs from "fs/promises";
import { createWriteStream } from "fs";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as NodeWebReadableStream } from "stream/web";
import { randomUUID } from "crypto";
import type { StorageProvider, UploadResult } from "./types";
import { assertSafeExtension, assertSafeFolder, resolveInside } from "./paths";
import { createSizeCapTransform } from "./size-cap";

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

  async uploadFile(file: File, folder: string, opts: { ext: string }): Promise<UploadResult> {
    assertSafeFolder(folder);
    const filename = `${randomUUID()}.${assertSafeExtension(opts.ext)}`;
    const key = `${folder}/${filename}`;
    const filePath = resolveInside(this.baseDir, key);
    const dir = path.dirname(filePath);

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

    const url = `${this.baseUrl}/${key}`;
    return { url, key };
  }

  async uploadStream(
    body: ReadableStream<Uint8Array>,
    folder: string,
    opts: { ext: string; maxBytes: number },
  ): Promise<UploadResult & { size: number; head: Uint8Array }> {
    assertSafeFolder(folder);
    const filename = `${randomUUID()}.${assertSafeExtension(opts.ext)}`;
    const key = `${folder}/${filename}`;
    const filePath = resolveInside(this.baseDir, key);
    // Бичиж дуусах хүртэл ".part" нэртэй — хагас файл хэзээ ч `/uploads/...`-аар үйлчлэгдэхгүй.
    const partPath = `${filePath}.part`;
    const cap = createSizeCapTransform(opts.maxBytes);

    await fs.mkdir(path.dirname(filePath), { recursive: true });
    try {
      await pipeline(
        Readable.fromWeb(body as unknown as NodeWebReadableStream<Uint8Array>),
        cap,
        createWriteStream(partPath, { flags: "wx" }),
      );
      await fs.rename(partPath, filePath);
    } catch (err) {
      await fs.unlink(partPath).catch(() => {});
      throw err;
    }

    return { url: `${this.baseUrl}/${key}`, key, size: cap.bytes, head: cap.head };
  }

  async deleteFile(key: string): Promise<void> {
    let filePath: string;
    try {
      filePath = resolveInside(this.baseDir, key);
    } catch {
      console.warn(`[storage] deleteFile: аюултай key татгалзлаа: ${JSON.stringify(key)}`);
      return;
    }
    await fs.unlink(filePath).catch(() => {
      // Silently ignore — file may already be gone
    });
  }

  async stat(key: string): Promise<{ size: number } | null> {
    try {
      const s = await fs.stat(resolveInside(this.baseDir, key));
      return s.isFile() ? { size: s.size } : null;
    } catch {
      return null;
    }
  }
}
