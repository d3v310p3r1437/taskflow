/**
 * OPS-005 / PLAT-005: HTTP security headers (`next.config.ts` → `headers()`).
 * Цэвэр модуль — next.config болон тест хоёулаа ашиглана (`@/` alias-гүй импорт).
 *
 * CSP-ийн шийдэл:
 * - Next App Router нь inline `<script>` (RSC payload, next-themes) ашигладаг тул nonce-гүй хатуу
 *   `script-src` ажиллахгүй. Nonce нь бүх хуудсыг динамик болгож, proxy-д nonce үүсгэх шаардлагатай.
 * - Иймд ЗААВАЛ мөрдөх (enforced) CSP-д эвдрэх эрсдэлгүй директивүүдийг (clickjacking, `<base>`,
 *   форм илгээх чиглэл) тавьж, нөөцийн бүрэн бодлогыг `Content-Security-Policy-Report-Only`-оор
 *   илгээнэ: зөрчил зөвхөн browser console-д харагдана. Хэдэн өдөр зөрчилгүй бол enforced руу шилжүүлнэ.
 * - HSTS байхгүй: production нь дотоод сүлжээнд HTTP-ээр ажилладаг (HTTPS болсны дараа нэмнэ).
 *   `upgrade-insecure-requests` ч мөн адил тавихгүй.
 */

export type HeaderEntry = { key: string; value: string };

/** Ашиглагдаагүй browser API-ууд (камер/микрофон/байршил кодонд байхгүй — 3.8-д шалгасан). */
export const PERMISSIONS_POLICY = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "bluetooth=()",
  "midi=()",
  "magnetometer=()",
  "gyroscope=()",
  "accelerometer=()",
  "browsing-topics=()",
].join(", ");

/** Enforced: эвдрэх эрсдэлгүй директивүүд. */
export function enforcedCsp(): string {
  return [
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/** Report-Only: бүрэн нөөцийн бодлого (дараа нь enforced болгох зорилт). */
export function reportOnlyCsp(opts: { dev: boolean }): string {
  const scriptSrc = ["'self'", "'unsafe-inline'", ...(opts.dev ? ["'unsafe-eval'"] : [])];
  const connectSrc = ["'self'", ...(opts.dev ? ["ws:", "wss:"] : [])];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    // data:/blob: — mammoth (docx preview), URL.createObjectURL preview; OSM tile — газрын зураг сонгогч
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function securityHeaders(opts: { dev: boolean }): HeaderEntry[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Content-Security-Policy", value: enforcedCsp() },
    { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp(opts) },
  ];
}
