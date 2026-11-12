/**
 * Хадгалах замын хамгаалалт (HR-001/PLAT-001/QUIZ-006) ба клиентээс ирсэн upload URL-ийн
 * шалгалт (CHAT-001, FEED-002, REQ-005, ANN-002). Цэвэр модуль.
 */
import path from "path";
import { typeByExtension } from "./validate-upload";

export const UPLOAD_URL_PREFIX = "/uploads/";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const UUID_RE = new RegExp(`^${UUID}$`, "i");
const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export class UnsafeStoragePathError extends Error {
  constructor(what: string) {
    super(`Unsafe storage path: ${what}`);
    this.name = "UnsafeStoragePathError";
  }
}

/**
 * Хавтасны логик нэр: "/"-ээр тусгаарласан 1–4 сегмент, сегмент бүр [A-Za-z0-9_-].
 * `..`, `.`, хоосон сегмент, `\`, NUL, үнэмлэхүй зам — бүгд хориотой.
 */
export function assertSafeFolder(folder: string): string {
  const segs = folder.split("/");
  if (segs.length < 1 || segs.length > 4 || !segs.every((s) => SEGMENT_RE.test(s))) {
    throw new UnsafeStoragePathError(folder);
  }
  return folder;
}

/** Өргөтгөл: 1–8 жижиг латин үсэг/тоо. */
export function assertSafeExtension(ext: string): string {
  if (!/^[a-z0-9]{1,8}$/.test(ext)) throw new UnsafeStoragePathError(`ext ${ext}`);
  return ext;
}

/**
 * `key`-ийг `baseDir` дотор resolve хийнэ; гадагш гарвал (traversal) алдаа шиднэ.
 * Буцаах утга: үнэмлэхүй файл зам.
 */
export function resolveInside(baseDir: string, key: string): string {
  if (!key || key.includes("\0") || key.includes("\\") || key.startsWith("/") || path.isAbsolute(key)) {
    throw new UnsafeStoragePathError(key);
  }
  const base = path.resolve(baseDir);
  const full = path.resolve(base, key);
  if (!full.startsWith(base + path.sep)) throw new UnsafeStoragePathError(key);
  return full;
}

/** "/uploads/<key>" → key (traversal шалгалттай), буруу бол null. */
export function storageKeyFromUrl(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(UPLOAD_URL_PREFIX)) return null;
  const key = url.slice(UPLOAD_URL_PREFIX.length);
  if (!key || key.includes("..") || key.includes("\0") || key.includes("\\") || key.includes("//") || key.startsWith("/")) {
    return null;
  }
  return key;
}

export type OwnedUpload = { key: string; ext: string; mime: string; kind: string };

/**
 * Клиентээс ирсэн URL нь ЭНЭ байгууллагын тухайн модулийн хавтаст бидний хадгалсан файл мөн эсэх:
 * `/uploads/<module>/<orgId>[/<sub>]/<uuid>.<ext>` ба ext нь `allowedTypes`-д (FILE_TYPES түлхүүр).
 * Гадаад URL, өөр модуль/байгууллагын зам, traversal → null.
 */
export function parseOwnedUploadUrl(
  url: unknown,
  opts: { module: string; orgId: string; sub?: string; allowedTypes: readonly string[] },
): OwnedUpload | null {
  if (typeof url !== "string" || url.length > 1000) return null;
  if (!UUID_RE.test(opts.orgId)) return null;
  const sub = opts.sub ? `${escapeRe(opts.sub)}/` : "";
  const re = new RegExp(`^/uploads/${escapeRe(opts.module)}/${escapeRe(opts.orgId)}/${sub}${UUID}\\.([a-z0-9]{1,8})$`, "i");
  const m = re.exec(url);
  if (!m) return null;
  const ext = m[1]!.toLowerCase();
  const def = typeByExtension(ext);
  if (!def || !opts.allowedTypes.includes(def.ext)) return null;
  return { key: url.slice(UPLOAD_URL_PREFIX.length), ext, mime: def.mime, kind: def.kind };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * FILE-005/REQ-002: `/uploads/[...path]` маршрутын сегментүүдийг (Next-ээс decode хийгдсэн)
 * шалгаж хэвшүүлнэ. Татгалзах: хоосон, `.`, `..`, decode-ийн дараа `/` эсвэл `\` агуулсан
 * (`%2F`, `%5C`), NUL/удирдлагын тэмдэгт, `:` (Windows drive/ADS), төгсгөлийн цэг/зай
 * (Windows үүнийг хасаад өөр файл руу хандана). Амжилттай бол:
 * - `key`  — файлын системийн харьцангуй зам (эх бичлэгээр),
 * - `policyKey` / `policySegments` — бодлогын шалгалтад зориулсан жижиг үсэгтэй хувилбар
 *   (Windows дээр "Attachments" == "attachments").
 */
export function normalizeUploadSegments(
  segments: readonly string[] | null | undefined,
): { key: string; segments: string[]; policyKey: string; policySegments: string[] } | null {
  if (!segments || segments.length === 0 || segments.length > 8) return null;
  for (const s of segments) {
    if (typeof s !== "string" || s.length === 0 || s.length > 255) return null;
    if (s === "." || s === "..") return null;
    if (/[/\:\u0000-\u001f\u007f]/.test(s)) return null;
    if (/[. ]$/.test(s)) return null;
    // Windows: "~" enables 8.3 short-name aliases (ATTACH~1 → attachments) that dodge the
    // policy checks; reserved device names (CON, NUL, COM1, …) are not files.
    if (s.includes("~")) return null;
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) return null;
  }
  const segs = [...segments];
  const policySegments = segs.map((s) => s.toLowerCase());
  return { key: segs.join("/"), segments: segs, policyKey: policySegments.join("/"), policySegments };
}

/** Content-Disposition-д аюулгүй ASCII файлын нэр ([A-Za-z0-9._-]), хоосон бол "file". */
export function safeDownloadName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 120);
  return cleaned || "file";
}
