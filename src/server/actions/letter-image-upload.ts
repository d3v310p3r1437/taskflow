"use server";

import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { privateStorage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED   = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type AllowedMime = (typeof ALLOWED)[number];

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
    default:
      return false;
  }
}

export async function uploadLetterImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0)     return { ok: false, error: "Зураг сонгоогүй байна." };
    if (file.size > MAX_BYTES)        return { ok: false, error: "Зургийн хэмжээ 5MB-аас хэтрэхгүй байх ёстой." };
    if (!(ALLOWED as readonly string[]).includes(file.type)) {
      return { ok: false, error: "JPG, PNG, WebP эсвэл GIF зургийн файл зөвшөөрнө." };
    }
    const valid = await checkMagicBytes(file, file.type as AllowedMime);
    if (!valid) return { ok: false, error: "Файлын агуулга зургийн формат биш байна." };
    const { url } = await privateStorage.uploadFile(file, `letters/${orgId}`);
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
