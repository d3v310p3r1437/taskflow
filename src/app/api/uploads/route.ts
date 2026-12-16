/**
 * D-18 / FILE-001: нэвтрэлт + эрхийг body уншихаас ӨМНӨ шалгаж, файлыг санах ойд бүхэлд нь
 * ачаалалгүй диск рүү stream хийдэг upload маршрут. Server action-ий `bodySizeLimit` 6MB хэвээр.
 *
 * Протокол: `POST /api/uploads?module=<name>[&folder=<hr folder>]`, body = файлын түүхий байт
 * (multipart биш — stream-ээр задлахад шинэ dependency хэрэггүй), `Content-Type` = file.type,
 * `x-file-name` = encodeURIComponent(file.name). Хариу: ActionResult JSON.
 *
 * `src/proxy.ts`-ийн matcher энэ замыг алгасдаг: proxy ажилласан хүсэлтийн body-г Next 10MB хүртэл
 * санах ойд хувилж, түүнээс илүүг тасалдаг (`proxyClientMaxBodySize`). Session-ийг энд шалгана.
 */
import { NextRequest, NextResponse } from "next/server";
import { AuthError, getActiveSession, getSessionOrgId } from "@/lib/rbac";
import { isModuleEnabled } from "@/lib/modules/state";
import { uploadModuleKey } from "@/lib/storage/upload-modules";
import { privateStorage, validateUpload } from "@/lib/storage";
import { precheckUpload, uploadTooLargeMessage } from "@/lib/storage/validate-upload";
import { UploadTooLargeError } from "@/lib/storage/size-cap";
import {
  FILE_NAME_HEADER, checkContentLength, decodeFileNameHeader, headOnlyUpload, isSameOriginRequest,
} from "@/lib/storage/upload-request";
import type { UploadRouteData } from "@/lib/storage/upload-client";
import { registerUpload } from "@/lib/storage/registry";
import { UPLOAD_MODULES } from "./modules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req.headers.get("origin"), req.headers.get("host"))) {
    return fail(403, "Хандах эрхгүй.");
  }

  const params = req.nextUrl.searchParams;
  const mod = Object.hasOwn(UPLOAD_MODULES, params.get("module") ?? "")
    ? UPLOAD_MODULES[params.get("module")!]
    : undefined;
  if (!mod) return fail(400, "Хүсэлт буруу байна.");

  // 1. Нэвтрэлт + эрх (body-д огт хүрэхгүй). Түр нууц үгтэй/идэвхгүй хэрэглэгч → null (AUTH-009).
  const session = await getActiveSession(req.headers);
  if (!session) return fail(401, "Нэвтрэх шаардлагатай.");
  // RM-23: an upload that belongs to a module switched off for this organization is refused.
  const moduleKey = uploadModuleKey(params.get("module")!);
  if (moduleKey) {
    try {
      if (!(await isModuleEnabled(await getSessionOrgId(), moduleKey))) return fail(403, "Хандах эрхгүй.");
    } catch (err) {
      if (err instanceof AuthError) {
        return err.code === "UNAUTHENTICATED" ? fail(401, "Нэвтрэх шаардлагатай.") : fail(403, "Хандах эрхгүй.");
      }
      console.error("[uploads] module check failed:", err);
      return fail(500, "Файл хуулахад алдаа гарлаа.");
    }
  }
  let target;
  try {
    target = await mod.authorize(params);
  } catch (err) {
    if (err instanceof AuthError) {
      return err.code === "UNAUTHENTICATED"
        ? fail(401, "Нэвтрэх шаардлагатай.")
        : fail(403, "Хандах эрхгүй.");
    }
    console.error("[uploads] authorize failed:", err);
    return fail(500, "Файл хуулахад алдаа гарлаа.");
  }
  if (!target) return fail(400, "Хавтас буруу байна.");

  // 2. Мета шалгалт (өргөтгөл/MIME/зарласан хэмжээ) — body уншихаас өмнө
  const name = decodeFileNameHeader(req.headers.get(FILE_NAME_HEADER));
  if (!name) return fail(400, "Файл сонгоогүй байна.");
  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim();
  const pre = precheckUpload(name, type, mod.policy);
  if (!pre.ok) return fail(415, pre.error);

  const lengthCheck = checkContentLength(req.headers.get("content-length"), pre.maxBytes);
  if (lengthCheck === "too-large") return fail(413, uploadTooLargeMessage(pre.maxBytes));
  if (lengthCheck === "missing-or-empty" || !req.body) return fail(400, "Файл сонгоогүй байна.");

  // 3. Хатуу хязгаартай stream → диск
  let stored;
  try {
    stored = await privateStorage.uploadStream(req.body, target.folder, { ext: pre.ext, maxBytes: pre.maxBytes });
  } catch (err) {
    if (err instanceof UploadTooLargeError) return fail(413, uploadTooLargeMessage(pre.maxBytes));
    console.error("[uploads] stream failed:", err);
    return fail(500, "Файл хуулахад алдаа гарлаа.");
  }

  // 4. Агуулгын шалгалт (magic bytes) — action-уудтай ижил validateUpload
  const check = await validateUpload(headOnlyUpload(name, type, stored.size, stored.head), mod.policy);
  if (!check.ok) {
    await privateStorage.deleteFile(stored.key);
    return fail(415, check.error);
  }

  // 5. D-46: registry row (uploader + module); on failure the stored file is removed again
  try {
    await registerUpload({
      url: stored.url, uploaderId: session.user.id,
      fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size,
    });
  } catch (err) {
    console.error("[uploads] register failed:", err);
    return fail(500, "Файл хуулахад алдаа гарлаа.");
  }

  const data: UploadRouteData = {
    url:      stored.url,
    fileName: check.file.safeName,
    mimeType: check.file.mime,
    kind:     check.file.kind,
    fileSize: check.file.size,
  };
  return NextResponse.json({ ok: true, data });
}
