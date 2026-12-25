/**
 * D-18 / FILE-001: `/api/uploads?module=…` маршрутын модуль бүрийн бодлого.
 * `authorize` нь body уншихаас ӨМНӨ дуудагдана: эрх шалгаж, хадгалах хавтсыг СЕРВЕР тодорхойлно.
 * Хавтас, эрх нь хуучин server action-уудтай (uploadChatFile г.м.) яг ижил.
 * Зөвхөн 6MB-аас том файл хүлээдэг модулиуд энд байна; 5MB-ын зураг, HR баримт (клиент 5MB),
 * даалгаврын файл (клиент 5MB) server action-аараа үлдэнэ.
 */
import { requirePermission, requireAnyPermission, requireSession, getSessionOrgId } from "@/lib/rbac";
import { UPLOAD_LIMITS, UPLOAD_PRESETS, type UploadPolicy } from "@/lib/storage";

type Session = Awaited<ReturnType<typeof requireSession>>;

export type UploadTarget = { folder: string };

export type UploadModule = {
  policy: UploadPolicy;
  /** Эрхгүй бол AuthError шиднэ; буруу параметр бол null. */
  authorize: (params: URLSearchParams) => Promise<UploadTarget | null>;
};

async function orgFolder(session: Promise<Session>, prefix: string, suffix = ""): Promise<UploadTarget> {
  await session;
  const orgId = await getSessionOrgId();
  return { folder: `${prefix}/${orgId}${suffix}` };
}

export const UPLOAD_MODULES: Record<string, UploadModule> = {
  /** Файлын сан (Q-33: 50MB) — бүртгэлийг `registerRepositoryFile` хийнэ */
  repository: {
    policy: { types: UPLOAD_PRESETS.repository, maxBytes: UPLOAD_LIMITS.repository },
    authorize: () => orgFolder(requirePermission("files:manage"), "repository"),
  },
  /** Feed: зураг 5MB, видео 50MB (D-19) */
  feed: {
    policy: { types: UPLOAD_PRESETS.feed, maxBytes: { image: UPLOAD_LIMITS.image, video: UPLOAD_LIMITS.repository } },
    authorize: () => orgFolder(requireSession(), "feed"),
  },
  /** Чат: гишүүнчлэлийг sendMessage шалгана */
  chat: {
    policy: { types: UPLOAD_PRESETS.chat },
    authorize: () => orgFolder(requireSession(), "chat"),
  },
  announcement: {
    policy: { types: UPLOAD_PRESETS.announcement },
    authorize: () => orgFolder(requireAnyPermission(["announcement:manage", "announcement:manage:unit"]).then((r) => r.session), "announcements"),
  },
  serviceRequestAttachment: {
    policy: { types: UPLOAD_PRESETS.serviceRequestAttachment },
    authorize: () => orgFolder(requireSession(), "service-requests", "/attachments"),
  },
  /** MP-17: томилолтын тайлангийн хавсралт — хэн хавсаргахыг reportTrip шалгана */
  tripAttachment: {
    policy: { types: UPLOAD_PRESETS.serviceRequestAttachment },
    authorize: () => orgFolder(requireSession(), "trips"),
  },
  /** MP-18: журмын эх файл — хэн унших нь чиглүүлэлтээр (/api/policies/versions/{id}/file) */
  policyFile: {
    policy: { types: UPLOAD_PRESETS.policy },
    authorize: () => orgFolder(requirePermission("policy:manage"), "policies"),
  },
  /** MP-19: өргөдөл, хариуны хавсралт — хэн хавсаргах, татахыг src/lib/petitions/core.ts шалгана */
  petitionAttachment: {
    policy: { types: UPLOAD_PRESETS.serviceRequestAttachment },
    authorize: () => orgFolder(requireSession(), "petitions"),
  },
  /** MP-22: зөрчил, арга хэмжээний зураг — хэн хавсаргах, харахыг src/lib/safety/core.ts шалгана */
  safetyPhoto: {
    policy: { types: UPLOAD_PRESETS.photo },
    authorize: () => orgFolder(requireSession(), "safety"),
  },
};
