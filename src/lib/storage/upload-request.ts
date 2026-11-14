/**
 * D-18: `/api/uploads` маршрутын цэвэр туслахууд (IO/session-гүй) — тестэд хялбар.
 */

/** Header-ээр ирэх файлын нэр (`encodeURIComponent`-оор кодлосон), буруу бол null. */
export const FILE_NAME_HEADER = "x-file-name";

export function decodeFileNameHeader(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 1024) return null;
  try {
    const name = decodeURIComponent(raw).trim();
    return name.length > 0 ? name : null;
  } catch {
    return null;
  }
}

/**
 * CSRF хамгаалалт: `Origin` header байгаа бол `Host`-той ижил байх ёстой (server action-тай ижил дүрэм).
 * Origin байхгүй (зарим хуучин клиент) → cookie SameSite=Lax хамгаална, зөвшөөрнө.
 */
export function isSameOriginRequest(origin: string | null | undefined, host: string | null | undefined): boolean {
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export type ContentLengthCheck = "ok" | "missing-or-empty" | "too-large";

/**
 * `Content-Length`-ийг body уншихаас өмнө шалгана. Header байхгүй (chunked) бол stream-ийн
 * хатуу хязгаар хамгаална тул "ok". 0 → хоосон файл.
 */
export function checkContentLength(raw: string | null | undefined, maxBytes: number): ContentLengthCheck {
  if (raw == null || raw === "") return "ok";
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return "missing-or-empty";
  if (n === 0) return "missing-or-empty";
  return n > maxBytes ? "too-large" : "ok";
}

/** Magic-bytes шалгалтад `validateUpload`-д өгөх File-тэй төстэй объект (head + бодит хэмжээ). */
export function headOnlyUpload(name: string, type: string, size: number, head: Uint8Array) {
  return {
    name,
    type,
    size,
    slice: (start?: number, end?: number) => new Blob([head.slice(start, end)]),
  };
}
