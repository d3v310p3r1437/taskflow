/** Файлын сангийн цэвэр дүрмүүд (DB/session/IO-гүй). */

// Статикаар үйлчлэх үед браузерт HTML/script болж ажиллах эсвэл гүйцэтгэгдэх өргөтгөлүүд
const BLOCKED_EXTENSIONS = new Set([
  "html", "htm", "svg", "xml", "xhtml",
  "js", "jsx", "ts", "tsx", "mjs", "cjs",
  "php", "py", "rb", "pl", "sh", "bat", "cmd", "ps1", "exe", "dll",
]);

/** Хуулсан файлын нэрийг цэвэрлэнэ (зам тусгаарлагч, "..", аюултай тэмдэгт). */
export function sanitizeRepositoryFileName(fileName: string): string {
  const rawName = (fileName || "file")
    .replace(/[/\\]/g, "")
    .replace(/\.\./g, "");
  return rawName.replace(/[^\w.\-Ѐ-ӿ᠀-᢯ ]/g, "_").trim() || "file";
}

/** Цэвэрлэсэн нэрийн өргөтгөл хориотой бол мессеж, үгүй бол null. */
export function checkUploadExtension(safeName: string): string | null {
  const ext = safeName.includes(".") ? safeName.split(".").pop()!.toLowerCase() : "";
  return BLOCKED_EXTENSIONS.has(ext) ? `".${ext}" өргөтгөлтэй файл хуулах боломжгүй.` : null;
}

/**
 * Хавтас/файлыг засах, устгах, зөөх, хандалт тохируулах эрх: эзэмшигч, эсвэл (Q-27, D-17 / FILE-002)
 * `files:admin` — бусдын болон эзэнгүй болсон (createdBy NULL) зүйлийг ч удирдана.
 * Дуудагч нь аль хэдийн requirePermission("files:manage") давсан.
 */
export function canModifyRepositoryItem(args: {
  ownerId: string | null;
  sessionUserId: string;
  isAdmin?: boolean;
}): boolean {
  return !!args.isAdmin || (args.ownerId !== null && args.ownerId === args.sessionUserId);
}

/**
 * FILE-003 / Q-27: давхар нэрийг дарж бичихгүй — «нэр (2).ext», «нэр (3).ext» ... эхний чөлөөтэйг.
 * `taken` — тухайн хавтас дахь одоогийн нэрс.
 */
export function uniqueRepositoryName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const hasExt = dot > 0;
  const base = hasExt ? name.slice(0, dot) : name;
  const ext = hasExt ? name.slice(dot) : "";
  for (let n = 2; n < 10_000; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base} (${Date.now()})${ext}`;
}

/** HR файл хуулах үед клиентийн сонгож болох хавтаснууд (HR-001/PLAT-001 allowlist). */
export const HR_UPLOAD_FOLDERS = ["hr-docs", "employee-photos"] as const;

/**
 * HR файл хуулах хавтасны зам: super-admin `${folder}`, бусад `${orgId}/${folder}`.
 * `folder` нь HR_UPLOAD_FOLDERS-д байхгүй (`../` г.м.) эсвэл orgId дутуу бол null.
 */
export function resolveHrStorageFolder(
  superAdmin: boolean,
  orgId: string | null,
  folder: string,
): string | null {
  if (!(HR_UPLOAD_FOLDERS as readonly string[]).includes(folder)) return null;
  if (superAdmin) return folder;
  return orgId ? `${orgId}/${folder}` : null;
}
