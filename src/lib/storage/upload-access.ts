/**
 * FILE-005/REQ-002: `/uploads/[...path]` маршрутын бодлогын цэвэр логик.
 * Оролт нь `normalizeUploadSegments`-ийн `policySegments` (жижиг үсэгтэй, хэвшсэн).
 */
import { UUID_RE } from "./paths";

/** path[0] нь хавтасны нэр, path[1] нь orgId байх угтварууд. */
const PREFIX_FIRST = new Set([
  "chat", "letters", "briefings", "announcements", "tasks", "service-requests", "feed", "quiz",
]);

/** {orgId}/ доорх hr:read шаардах дэд хавтсууд (employee-photos нь avatar тул хасагдсан). */
const HR_SUBFOLDERS = new Set(["hr-docs"]);

export type UploadAccessPolicy =
  | { allow: false; reason: "repository" | "service-request-attachment" | "trip-attachment" | "policy-file" | "petition-attachment" | "safety-photo" | "unknown" | "no-org" }
  | { allow: true; fileOrgId: string; requireHrRead: boolean; isChat: boolean };

export function classifyUploadPath(policySegments: readonly string[]): UploadAccessPolicy {
  const [first = "", second = "", third = ""] = policySegments;

  // Файлын сан /api/files/{id}/download-оор (хавтасны хуваалцалтын шалгалттай)
  if (first === "repository") return { allow: false, reason: "repository" };

  // MP-17: зөвхөн /api/trips/attachments/{id}-ээр (томилолтын талууд, удирдлага)
  if (first === "trips") return { allow: false, reason: "trip-attachment" };

  // MP-18: зөвхөн /api/policies/versions/{id}/file-ээр (журамд хамаарах ажилтан, удирдлага)
  if (first === "policies") return { allow: false, reason: "policy-file" };

  // MP-19: зөвхөн /api/petitions/attachments/{id}-ээр (иргэний мэдээлэл харах эрхтэй хүн)
  if (first === "petitions") return { allow: false, reason: "petition-attachment" };

  // MP-22: зөвхөн /api/safety/photos/{id}-ээр (мэдээллийг харах эрхтэй хүн)
  if (first === "safety") return { allow: false, reason: "safety-photo" };

  if (PREFIX_FIRST.has(first)) {
    // {prefix}/{orgId}/... — orgId заавал (хуучин orgId-гүй файл → fail-closed)
    if (!UUID_RE.test(second)) return { allow: false, reason: "no-org" };
    // Хүсэлтийн хавсралт зөвхөн /api/requests/attachments/{id}-ээр (талуудыг шалгадаг)
    if (first === "service-requests" && third === "attachments") {
      return { allow: false, reason: "service-request-attachment" };
    }
    return { allow: true, fileOrgId: second, requireHrRead: false, isChat: first === "chat" };
  }

  if (UUID_RE.test(first)) {
    // {orgId}/{subfolder}/{file} (HR, employee-photos)
    return { allow: true, fileOrgId: first, requireHrRead: HR_SUBFOLDERS.has(second), isChat: false };
  }

  return { allow: false, reason: "unknown" };
}

/** Зургийг inline, бусад бүх төрлийг attachment болгон өгнө (SVG хадгалагддаггүй). */
export function isInlineImageMime(mime: string): boolean {
  return mime === "image/jpeg" || mime === "image/png" || mime === "image/gif" || mime === "image/webp";
}
