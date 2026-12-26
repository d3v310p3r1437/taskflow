/**
 * OPS-005 / PLAT-005: HTTP security headers (`next.config.ts` → `headers()`).
 * Цэвэр модуль — next.config болон тест хоёулаа ашиглана (`@/` alias-гүй импорт).
 *
 * CSP-ийн шийдэл:
 * - Энд бүх хариуд ЗААВАЛ мөрдөх (enforced) эвдрэх эрсдэлгүй директивүүд (clickjacking, `<base>`,
 *   форм илгээх чиглэл).
 * - Нөөцийн бүрэн, nonce-тэй strict бодлогыг `src/proxy.ts` хүсэлт бүрт тавина (`src/lib/security/csp.ts`,
 *   9.1 / D-47): анхдагч нь Report-Only (зөрчил `/api/csp-report` → лог), `CSP_MODE=enforce` бол мөрдөнө.
 * - HSTS байхгүй: production нь дотоод сүлжээнд HTTP-ээр ажилладаг (HTTPS болсны дараа нэмнэ).
 *   `upgrade-insecure-requests` ч мөн адил тавихгүй.
 */

export type HeaderEntry = { key: string; value: string };

/** Ашиглагдаагүй browser API-ууд (микрофон/байршил кодонд байхгүй — 3.8-д шалгасан); камер зөвхөн өөрийн хуудсанд. */
export const PERMISSIONS_POLICY = [
  "camera=(self)", // ирцийн QR уншигч (/attendance/scan)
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

export function securityHeaders(): HeaderEntry[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Content-Security-Policy", value: enforcedCsp() },
    // Report-Only / strict CSP: per request in src/proxy.ts (nonce) — 9.1
  ];
}
