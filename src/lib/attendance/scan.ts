/** In-app QR reader (PWA plan, stage 4). Client-safe. */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The page inside this app that a scanned attendance QR opens, or null for any other QR. The address in
 * the code is never followed: only its two values are taken, and the server checks both.
 */
export function attendanceQrPath(text: string): string | null {
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  const o = url.searchParams.get("o") ?? "", t = url.searchParams.get("t") ?? "";
  if (url.pathname !== "/attendance/qr" || !UUID.test(o) || !/^[\w-]{16}$/.test(t)) return null;
  return `/attendance/qr?${new URLSearchParams({ o, t })}`;
}

/** Browsers give the camera to HTTPS pages (and localhost) only. */
export const cameraSupported = () => typeof navigator.mediaDevices?.getUserMedia === "function";

export function cameraErrorText(name: string): string {
  if (name === "NotAllowedError" || name === "SecurityError") return "Камер ашиглах зөвшөөрөл өгөөгүй байна. Утасныхаа тохиргооноос энэ апп-д камерыг зөвшөөрөөд дахин оролдоно уу.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Энэ төхөөрөмжид камер олдсонгүй.";
  if (name === "NotReadableError" || name === "AbortError") return "Камерыг өөр апп ашиглаж байна. Түүнийг хаагаад дахин оролдоно уу.";
  return "Камер нээгдсэнгүй. Дахин оролдоно уу.";
}
