/**
 * 9.1 / D-25 (б) / D-47 (а): per-request strict Content-Security-Policy with a script nonce.
 * Pure module (Edge-safe — used by `src/proxy.ts`; no `@/` alias imports).
 *
 * - `script-src 'nonce-…' 'strict-dynamic'`: only scripts carrying this request's nonce run, plus
 *   what they load (Next chunks, dynamic imports). Next reads the nonce from the *request*
 *   `content-security-policy(-report-only)` header and stamps it on its own inline scripts;
 *   next-themes gets it from the root layout (`x-nonce`). Inline event handlers / injected
 *   `<script>` without the nonce are blocked → real XSS protection.
 * - `'self'` stays for browsers without CSP3 (ignored next to 'strict-dynamic').
 * - `style-src 'unsafe-inline'` stays: Radix / Tailwind / brand colours set inline styles.
 * - Mode: `CSP_MODE=enforce` → `Content-Security-Policy`; anything else → Report-Only (the
 *   default until a week of production reports shows no violations, D-47).
 */

export type CspMode = "report" | "enforce";

export const CSP_REPORT_PATH = "/api/csp-report";

/** 128-bit random nonce, base64 (Web Crypto — works in the Edge/Node proxy runtime). */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function strictCsp(opts: { nonce: string; dev: boolean }): string {
  if (!/^[A-Za-z0-9+/]{20,}={0,2}$/.test(opts.nonce)) throw new Error("strictCsp: invalid nonce");
  const scriptSrc = ["'self'", `'nonce-${opts.nonce}'`, "'strict-dynamic'", ...(opts.dev ? ["'unsafe-eval'"] : [])];
  const connectSrc = ["'self'", ...(opts.dev ? ["ws:", "wss:"] : [])];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    // data:/blob: — mammoth (docx preview), URL.createObjectURL preview; OSM tile — map picker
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
    `report-uri ${CSP_REPORT_PATH}`,
  ].join("; ");
}

export function cspMode(env: string | undefined): CspMode {
  return env === "enforce" ? "enforce" : "report";
}

export function cspHeaderName(mode: CspMode): string {
  return mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}
