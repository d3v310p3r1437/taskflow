"use server";

import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { privateStorage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_TYPES: Record<string, string[]> = {
  "image/jpeg":    [".jpg", ".jpeg"],
  "image/png":     [".png"],
  "image/gif":     [".gif"],
  "image/webp":    [".webp"],
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIX  = "/uploads/";

// Verify actual file content matches the declared MIME type via magic bytes.
async function checkMagicBytes(file: File, mime: string): Promise<boolean> {
  // Read only the first 16 bytes — enough for all checked signatures
  const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  switch (mime) {
    case "image/jpeg":
      return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    case "image/png":
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    case "image/gif":
      return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
    case "image/webp":
      // RIFF at bytes 0-3, WEBP at bytes 8-11
      return (
        buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
        buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
      );
    case "application/pdf":
      return buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
    // DOCX and XLSX are ZIP-based — PK signature
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return buf[0] === 0x50 && buf[1] === 0x4B && buf[2] === 0x03 && buf[3] === 0x04;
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

export async function uploadChatFile(
  formData: FormData,
): Promise<ActionResult<{ fileUrl: string; fileName: string; fileType: string; fileSize: number }>> {
  try {
    // Require authenticated session (no specific permission — membership checked in sendMessage)
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };
    if (file.size > MAX_BYTES)     return { ok: false, error: "Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };

    // 1. Check declared MIME type is in the allowed list
    const allowedExts = ALLOWED_TYPES[file.type];
    if (!allowedExts) return { ok: false, error: "Зөвшөөрөгдөөгүй файлын төрөл." };

    // 2. Check file extension matches declared MIME type
    const dotIdx = file.name.lastIndexOf(".");
    const ext    = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
    if (!allowedExts.includes(ext)) {
      return { ok: false, error: "Файлын нэр болон төрөл таарахгүй байна." };
    }

    // 3. Verify actual content via magic bytes (prevents .exe renamed to .jpg)
    const magicOk = await checkMagicBytes(file, file.type);
    if (!magicOk) return { ok: false, error: "Файлын агуулга зарласан төрөлтэй таарахгүй байна." };

    const safeFileName = sanitizeFileName(file.name);
    const { url } = await privateStorage.uploadFile(file, `chat/${orgId}`);

    return { ok: true, data: { fileUrl: url, fileName: safeFileName, fileType: file.type, fileSize: file.size } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

export async function deleteChatFile(url: string): Promise<ActionResult> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    if (!url.startsWith(PREFIX)) return { ok: false, error: "Файлын URL буруу." };
    const key = url.slice(PREFIX.length); // e.g. "chat/orgid/uuid.jpg"

    // Path traversal protection
    if (key.includes("..") || key.includes("\0") || key.startsWith("/")) {
      return { ok: false, error: "Файлын URL буруу." };
    }

    // Validate folder structure: must be chat/<orgId>/...
    const segments = key.split("/");
    if (segments[0] !== "chat") return { ok: false, error: "Хандах эрхгүй." };
    const fileOrgId = segments[1] ?? "";
    if (!UUID_RE.test(fileOrgId)) return { ok: false, error: "Хандах эрхгүй." };
    if (fileOrgId !== orgId) return { ok: false, error: "Хандах эрхгүй." };

    await privateStorage.deleteFile(key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
