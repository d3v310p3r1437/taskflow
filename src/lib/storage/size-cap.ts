/**
 * D-18 / FILE-001: stream-ээр ирж буй upload-ын хэмжээг хатуу хязгаарлана.
 * Цэвэр модуль (IO-гүй) — `LocalStorageProvider.uploadStream` ашиглана.
 */
import { Transform, type TransformCallback } from "stream";

export class UploadTooLargeError extends Error {
  constructor(public readonly maxBytes: number) {
    super(`Upload exceeds ${maxBytes} bytes`);
    this.name = "UploadTooLargeError";
  }
}

export type SizeCapTransform = Transform & {
  /** Нийт дамжсан байт */
  readonly bytes: number;
  /** Эхний `headBytes` байт (magic bytes шалгалтад) */
  readonly head: Uint8Array;
};

/**
 * Байт тоолж, `maxBytes`-ээс хэтэрмэгц `UploadTooLargeError`-ээр stream-ийг таслана
 * (хэтэрсэн chunk-ийг дамжуулахгүй). Эхний `headBytes` байтыг санах ойд хадгална.
 */
export function createSizeCapTransform(maxBytes: number, headBytes = 4096): SizeCapTransform {
  let bytes = 0;
  const headChunks: Buffer[] = [];
  let headLen = 0;

  const t = new Transform({
    transform(chunk: Buffer, _enc: BufferEncoding, cb: TransformCallback) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buf.length;
      if (bytes > maxBytes) {
        cb(new UploadTooLargeError(maxBytes));
        return;
      }
      if (headLen < headBytes) {
        const part = buf.subarray(0, headBytes - headLen);
        headChunks.push(part);
        headLen += part.length;
      }
      cb(null, buf);
    },
  });

  Object.defineProperty(t, "bytes", { get: () => bytes });
  Object.defineProperty(t, "head", { get: () => new Uint8Array(Buffer.concat(headChunks)) });
  return t as SizeCapTransform;
}
