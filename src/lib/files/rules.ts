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
 * Хавтас/файлыг засах, устгах, зөөх эрх. Одоогоор ЗӨВХӨН үүсгэгч (Q-27 "админ"-ы утга: DECISIONS D-17).
 * Дуудагч нь аль хэдийн requirePermission("files:manage") давсан.
 */
export function canModifyRepositoryItem(args: {
  ownerId: string | null;
  sessionUserId: string;
}): boolean {
  return args.ownerId === args.sessionUserId;
}

/** HR файл хуулах хавтасны зам: super-admin клиентийн хавтасыг шууд, бусад `${orgId}/${folder}`. */
export function resolveHrStorageFolder(
  superAdmin: boolean,
  orgId: string | null,
  folder: string,
): string {
  return superAdmin ? folder : `${orgId}/${folder}`;
}
