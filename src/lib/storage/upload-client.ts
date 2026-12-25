/**
 * D-18: клиент талын upload — `/api/uploads` маршрут руу файлыг түүхий body-оор илгээнэ
 * (server action-ий 6MB хязгаараас том файлд). Сервер бүх шалгалтыг дахин хийнэ.
 */
import type { ActionResult } from "@/server/actions/types";
import { FILE_NAME_HEADER } from "./upload-request";

export type UploadRouteModule = "repository" | "feed" | "chat" | "announcement" | "serviceRequestAttachment" | "tripAttachment" | "policyFile" | "petitionAttachment" | "safetyPhoto";

export type UploadRouteData = {
  url:      string;
  fileName: string;
  mimeType: string;
  kind:     string;
  fileSize: number;
};

export async function uploadViaRoute(
  module: UploadRouteModule,
  file: File,
  params: Record<string, string> = {},
): Promise<ActionResult<UploadRouteData>> {
  const qs = new URLSearchParams({ ...params, module });
  try {
    const res = await fetch(`/api/uploads?${qs.toString()}`, {
      method: "POST",
      body: file,
      headers: {
        "content-type": file.type || "application/octet-stream",
        [FILE_NAME_HEADER]: encodeURIComponent(file.name),
      },
    });
    const json = (await res.json().catch(() => null)) as ActionResult<UploadRouteData> | null;
    if (json && typeof json === "object" && "ok" in json) return json;
    if (res.status === 413) return { ok: false, error: "Файлын хэмжээ хэтэрсэн байна." };
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}
