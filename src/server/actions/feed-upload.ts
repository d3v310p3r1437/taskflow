"use server";

import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { privateStorage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

const IMAGE_TYPES: Record<string, string[]> = {
  "image/jpeg":  [".jpg", ".jpeg"],
  "image/png":   [".png"],
  "image/gif":   [".gif"],
  "image/webp":  [".webp"],
};

const VIDEO_TYPES: Record<string, string[]> = {
  "video/mp4":  [".mp4"],
  "video/webm": [".webm"],
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIX  = "/uploads/";

async function checkMagicBytes(file: File, mime: string): Promise<boolean> {
  const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  switch (mime) {
    case "image/jpeg":
      return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    case "image/png":
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    case "image/gif":
      return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
    case "image/webp":
      return (
        buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
        buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
      );
    case "video/mp4":
      // ftyp box at offset 4
      return buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70;
    case "video/webm":
      // EBML magic
      return buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3;
    default:
      return false;
  }
}

function sanitizeFileName(name: string): string {
  return name
    .replace(/[/\\:*?"<>|]/g, "_")
    .replace(/\.\./g, "_")
    .replace(/^\./g, "_")
    .trim()
    .slice(0, 200) || "file";
}

export type FeedMediaUploadData = {
  fileUrl:  string;
  fileName: string;
  fileType: string; // "image" | "video"
  mimeType: string;
  fileSize: number;
};

export async function uploadFeedMedia(
  formData: FormData,
): Promise<ActionResult<FeedMediaUploadData>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };

    const isImage = !!IMAGE_TYPES[file.type];
    const isVideo = !!VIDEO_TYPES[file.type];

    if (!isImage && !isVideo) {
      return { ok: false, error: "Зөвхөн зураг (JPEG, PNG, GIF, WebP) эсвэл видео (MP4, WebM) зөвшөөрнө." };
    }

    if (isImage && file.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: "Зурагны хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };
    }
    if (isVideo && file.size > MAX_VIDEO_BYTES) {
      return { ok: false, error: "Видеоны хэмжээ 50MB-аас хэтрэхгүй байх ёстой." };
    }

    const allowedExts = isImage ? IMAGE_TYPES[file.type]! : VIDEO_TYPES[file.type]!;
    const dotIdx = file.name.lastIndexOf(".");
    const ext    = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
    if (!allowedExts.includes(ext)) {
      return { ok: false, error: "Файлын нэр болон төрөл таарахгүй байна." };
    }

    const magicOk = await checkMagicBytes(file, file.type);
    if (!magicOk) {
      return { ok: false, error: "Файлын агуулга зарласан төрөлтэй таарахгүй байна." };
    }

    const safeFileName = sanitizeFileName(file.name);
    const { url } = await privateStorage.uploadFile(file, `feed/${orgId}`);

    return {
      ok: true,
      data: {
        fileUrl:  url,
        fileName: safeFileName,
        fileType: isImage ? "image" : "video",
        mimeType: file.type,
        fileSize: file.size,
      },
    };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

export async function deleteFeedMedia(url: string): Promise<ActionResult> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    if (!url.startsWith(PREFIX)) return { ok: false, error: "Файлын URL буруу." };
    const key = url.slice(PREFIX.length);

    if (key.includes("..") || key.includes("\0") || key.startsWith("/")) {
      return { ok: false, error: "Файлын URL буруу." };
    }

    const segments = key.split("/");
    if (segments[0] !== "feed") return { ok: false, error: "Хандах эрхгүй." };
    const fileOrgId = segments[1] ?? "";
    if (!UUID_RE.test(fileOrgId)) return { ok: false, error: "Хандах эрхгүй." };
    if (fileOrgId !== orgId) return { ok: false, error: "Хандах эрхгүй." };

    await privateStorage.deleteFile(key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
