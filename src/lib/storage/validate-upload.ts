/**
 * Q-33: нэгдсэн upload шалгалт — allowlist (өргөтгөл) + MIME + magic bytes + хэмжээ.
 * Цэвэр модуль (DB/session/IO-гүй) — server action бүр үүнийг дууддаг.
 *
 * Хадгалах өргөтгөл, MIME-ийг СЕРВЕР тодорхойлно (`ext`, `mime`): клиентийн `file.name`
 * өргөтгөл/`file.type` зөвхөн allowlist-ээс төрөл сонгоход ашиглагдаж, агуулга (magic bytes)
 * түүнтэй таарах ёстой.
 */

export type UploadKind = "image" | "document" | "video" | "archive" | "text";

/** Q-33 хэмжээ: зураг 5MB / баримт 20MB / файлын сан 50MB. */
export const UPLOAD_LIMITS = {
  image:      5 * 1024 * 1024,
  document:   20 * 1024 * 1024,
  repository: 50 * 1024 * 1024,
} as const;

type FileTypeDef = {
  /** Хадгалах (canonical) өргөтгөл — MIME-ээс гарна */
  ext:   string;
  /** Хүлээн авах өргөтгөлүүд (file.name-ийн) */
  exts:  string[];
  /** Canonical MIME (хадгалах/үйлчлэх) */
  mime:  string;
  /** Клиентийн зарласан MIME-ийн зөвшөөрөгдөх утгууд (хоосон/octet-stream үргэлж зөвшөөрнө) */
  mimes: string[];
  kind:  UploadKind;
  magic: (b: Uint8Array) => boolean;
};

const startsWith = (b: Uint8Array, sig: number[], offset = 0) =>
  sig.every((v, i) => b[offset + i] === v);

const ZIP  = (b: Uint8Array) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]);
const OLE2 = (b: Uint8Array) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const FTYP = (b: Uint8Array) => startsWith(b, [0x66, 0x74, 0x79, 0x70], 4);
/** Текст файл: эхний хэсэгт NUL байт байхгүй */
const TEXT = (b: Uint8Array) => !b.includes(0x00);

/** Бүх зөвшөөрөгдсөн төрөл (allowlist). Энд байхгүй өргөтгөл хэзээ ч хадгалагдахгүй. */
export const FILE_TYPES: Record<string, FileTypeDef> = {
  jpg:  { ext: "jpg",  exts: ["jpg", "jpeg"], mime: "image/jpeg", mimes: ["image/jpeg", "image/jpg", "image/pjpeg"], kind: "image",
          magic: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  png:  { ext: "png",  exts: ["png"],  mime: "image/png",  mimes: ["image/png"],  kind: "image",
          magic: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  gif:  { ext: "gif",  exts: ["gif"],  mime: "image/gif",  mimes: ["image/gif"],  kind: "image",
          magic: (b) => startsWith(b, [0x47, 0x49, 0x46, 0x38]) },
  webp: { ext: "webp", exts: ["webp"], mime: "image/webp", mimes: ["image/webp"], kind: "image",
          magic: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8) },

  pdf:  { ext: "pdf",  exts: ["pdf"],  mime: "application/pdf", mimes: ["application/pdf"], kind: "document",
          magic: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46]) },
  doc:  { ext: "doc",  exts: ["doc"],  mime: "application/msword", mimes: ["application/msword"], kind: "document", magic: OLE2 },
  docx: { ext: "docx", exts: ["docx"], mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], kind: "document", magic: ZIP },
  xls:  { ext: "xls",  exts: ["xls"],  mime: "application/vnd.ms-excel", mimes: ["application/vnd.ms-excel"], kind: "document", magic: OLE2 },
  xlsx: { ext: "xlsx", exts: ["xlsx"], mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], kind: "document", magic: ZIP },
  ppt:  { ext: "ppt",  exts: ["ppt"],  mime: "application/vnd.ms-powerpoint", mimes: ["application/vnd.ms-powerpoint"], kind: "document", magic: OLE2 },
  pptx: { ext: "pptx", exts: ["pptx"], mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          mimes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"], kind: "document", magic: ZIP },

  mp4:  { ext: "mp4",  exts: ["mp4"],  mime: "video/mp4",  mimes: ["video/mp4"],  kind: "video", magic: FTYP },
  webm: { ext: "webm", exts: ["webm"], mime: "video/webm", mimes: ["video/webm"], kind: "video",
          magic: (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]) },
  mov:  { ext: "mov",  exts: ["mov"],  mime: "video/quicktime", mimes: ["video/quicktime"], kind: "video", magic: FTYP },

  zip:  { ext: "zip",  exts: ["zip"],  mime: "application/zip",
          mimes: ["application/zip", "application/x-zip-compressed"], kind: "archive", magic: ZIP },
  rar:  { ext: "rar",  exts: ["rar"],  mime: "application/vnd.rar",
          mimes: ["application/vnd.rar", "application/x-rar-compressed", "application/x-rar"], kind: "archive",
          magic: (b) => startsWith(b, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]) },
  "7z": { ext: "7z",   exts: ["7z"],   mime: "application/x-7z-compressed", mimes: ["application/x-7z-compressed"], kind: "archive",
          magic: (b) => startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]) },

  txt:  { ext: "txt",  exts: ["txt"],  mime: "text/plain", mimes: ["text/plain"], kind: "text", magic: TEXT },
  csv:  { ext: "csv",  exts: ["csv"],  mime: "text/csv",
          mimes: ["text/csv", "text/plain", "application/vnd.ms-excel", "application/csv"], kind: "text", magic: TEXT },
};

/** Модуль бүрийн allowlist (FILE_TYPES-ийн түлхүүрүүд). */
export const UPLOAD_PRESETS = {
  /** Зураг (аватар, лого, briefing, захидал, хүсэлт, тест) */
  image:        ["jpg", "png", "gif", "webp"],
  /** Ажилтны зураг */
  photo:        ["jpg", "png", "webp"],
  /** HR баримт: зураг + PDF */
  hrDocument:   ["jpg", "png", "webp", "pdf"],
  chat:         ["jpg", "png", "gif", "webp", "pdf", "docx", "xlsx"],
  policy:       ["pdf", "doc", "docx"],
  announcement: ["jpg", "png", "webp", "pdf", "doc", "docx"],
  task:         ["jpg", "png", "webp", "pdf", "docx", "xlsx"],
  serviceRequestAttachment: ["jpg", "png", "webp", "pdf", "doc", "docx", "xls", "xlsx", "pptx"],
  /** Feed: зураг + видео */
  feed:         ["jpg", "png", "gif", "webp", "mp4", "webm"],
  /** Файлын сан: бүх allowlist */
  repository:   Object.keys(FILE_TYPES),
} as const satisfies Record<string, readonly string[]>;

export type UploadPolicy = {
  /** Зөвшөөрөгдөх FILE_TYPES түлхүүрүүд */
  types: readonly string[];
  /**
   * Дээд хэмжээ (байт). Тоо өгвөл бүх төрөлд; өгөхгүй бол Q-33: зураг 5MB,
   * бусад 20MB (видео/архив зөвхөн файлын сан/feed — тэд `maxBytes`-ээ өгнө).
   */
  maxBytes?: number | Partial<Record<UploadKind, number>>;
};

export type ValidatedUpload = {
  /** Серверийн тодорхойлсон хадгалах өргөтгөл */
  ext:      string;
  /** Серверийн тодорхойлсон MIME */
  mime:     string;
  kind:     UploadKind;
  size:     number;
  /** Харуулах нэр (зам/удирдлагын тэмдэгтгүй, ≤200) — хадгалах замд ХЭЗЭЭ Ч ашиглахгүй */
  safeName: string;
};

export type UploadCheck = { ok: true; file: ValidatedUpload } | { ok: false; error: string };

/** Upload-д шаардлагатай File-ийн хэсэг (тестэд хялбар). */
export type UploadLike = Pick<File, "name" | "type" | "size" | "slice">;

const MB = 1024 * 1024;
const fmtMb = (n: number) => `${Math.round((n / MB) * 10) / 10}MB`;

function defaultLimit(kind: UploadKind): number {
  return kind === "image" ? UPLOAD_LIMITS.image : UPLOAD_LIMITS.document;
}

function limitFor(policy: UploadPolicy, kind: UploadKind): number {
  if (typeof policy.maxBytes === "number") return policy.maxBytes;
  return policy.maxBytes?.[kind] ?? defaultLimit(kind);
}

/** Файлын нэрийн өргөтгөл (жижиг үсгээр), байхгүй бол "". */
export function fileExtension(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "";
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

/** Өргөтгөлөөр allowlist-ийн төрлийг олно. */
export function typeByExtension(ext: string): FileTypeDef | null {
  const e = ext.toLowerCase();
  for (const def of Object.values(FILE_TYPES)) if (def.exts.includes(e)) return def;
  return null;
}

/** Хадгалсан файлын canonical өргөтгөлөөс MIME (үйлчлэх үед). Үл мэдэгдэх → octet-stream. */
export function mimeForStoredExtension(ext: string): string {
  return typeByExtension(ext)?.mime ?? "application/octet-stream";
}

/** Харуулах нэрийг цэвэрлэнэ: зам тусгаарлагч, "..", удирдлагын/аюултай тэмдэгт хасна. */
export function sanitizeDisplayName(name: string): string {
  const cleaned = (name || "")
    .split(/[/\\]/).pop()!
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[:*?"<>|]/g, "_")
    .replace(/\.\./g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 200);
  return cleaned || "file";
}

function allowedLabel(types: readonly string[]): string {
  return [...new Set(types.map((t) => FILE_TYPES[t]?.ext.toUpperCase()).filter(Boolean))].join(", ");
}

/**
 * Upload-ыг шалгана. Амжилттай бол серверийн тодорхойлсон `ext`/`mime`-ийг буцаана —
 * `storage.uploadFile(file, folder, { ext })`-д дамжуулна.
 */
export type UploadPrecheck =
  | { ok: true; ext: string; kind: UploadKind; maxBytes: number }
  | { ok: false; error: string };

/**
 * D-18: агуулгыг уншихаас ӨМНӨ хийх шалгалт (өргөтгөлийн allowlist + зарласан MIME) ба
 * тухайн төрлийн дээд хэмжээ — stream upload-ын хатуу хязгаарыг үүнээс авна.
 */
export function precheckUpload(name: string, type: string | null | undefined, policy: UploadPolicy): UploadPrecheck {
  const def = typeByExtension(fileExtension(name));
  if (!def || !policy.types.includes(def.ext)) {
    return { ok: false, error: `Зөвшөөрөгдөөгүй файлын төрөл. Зөвшөөрөгдөх: ${allowedLabel(policy.types)}.` };
  }

  const declared = (type || "").toLowerCase();
  if (declared && declared !== "application/octet-stream" && !def.mimes.includes(declared)) {
    return { ok: false, error: "Файлын нэр болон төрөл таарахгүй байна." };
  }

  return { ok: true, ext: def.ext, kind: def.kind, maxBytes: limitFor(policy, def.kind) };
}

/** Хэмжээ хэтэрсэн үеийн мессеж (Монголоор). */
export function uploadTooLargeMessage(maxBytes: number): string {
  return `Файлын хэмжээ ${fmtMb(maxBytes)}-аас хэтрэхгүй байх ёстой.`;
}

export async function validateUpload(file: UploadLike | null | undefined, policy: UploadPolicy): Promise<UploadCheck> {
  if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };

  const pre = precheckUpload(file.name, file.type, policy);
  if (!pre.ok) return pre;
  const def = typeByExtension(pre.ext)!;

  const max = pre.maxBytes;
  if (file.size > max) {
    return { ok: false, error: uploadTooLargeMessage(max) };
  }

  const head = new Uint8Array(await file.slice(0, def.kind === "text" ? 4096 : 16).arrayBuffer());
  if (!def.magic(head)) {
    return { ok: false, error: "Файлын агуулга зарласан төрөлтэй таарахгүй байна." };
  }

  return {
    ok: true,
    file: { ext: def.ext, mime: def.mime, kind: def.kind, size: file.size, safeName: sanitizeDisplayName(file.name) },
  };
}
