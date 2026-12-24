/**
 * RM-23: `/api/uploads?module=<name>`-ийн нэрийг байгууллагын модулийн түлхүүртэй холбоно.
 * `null` = үндсэн (core) хэсэг, үргэлж нээлттэй. Шинэ upload модуль нэмбэл энд заавал ангилна
 * (tests/unit/module-guards.test.ts шалгана).
 */
import type { ModuleKey } from "@/lib/modules/registry";

export const UPLOAD_MODULE_KEYS: Record<string, ModuleKey | null> = {
  repository: "files",
  feed: "feed",
  chat: "chat",
  announcement: "announcements",
  serviceRequestAttachment: "requests",
  tripAttachment: "trips",
  policyFile: "policies",
  petitionAttachment: "petitions",
  safetyPhoto: "safety",
};

export function uploadModuleKey(name: string): ModuleKey | null {
  return Object.hasOwn(UPLOAD_MODULE_KEYS, name) ? UPLOAD_MODULE_KEYS[name]! : null;
}
