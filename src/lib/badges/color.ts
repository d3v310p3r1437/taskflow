/**
 * Цолны tier өнгө — hex → OKLCH хөрвүүлэлт + контраст анхааруулга.
 *
 * ⚠️ Энэ нь ӨГӨГДӨЛ (админ тохируулсан tier өнгө) боловсруулна — код дахь
 * hardcode өнгө БИШ. Preset (var(--badge-*)) нь theme-adaptive; custom OKLCH нь
 * ТОГТМОЛ (dark/light хоёуланд ижил) тул контраст анхааруулга чухал.
 *
 * Dependency ШААРДАХГҮЙ — цэвэр математик (sRGB → linear → OKLab → OKLCH).
 */

// #rrggbb → { r, g, b } 0..1. Буруу бол null.
function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

// sRGB суваг → линеар
function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** hex → "oklch(L C H)" string. Буруу hex бол null. */
export function hexToOklch(hex: string): string | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;

  const r = toLinear(rgb.r);
  const g = toLinear(rgb.g);
  const b = toLinear(rgb.b);

  // linear sRGB → LMS (OKLab)
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.sqrt(a * a + bb * bb);
  let H = (Math.atan2(bb, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return `oklch(${L.toFixed(4)} ${C.toFixed(4)} ${H.toFixed(2)})`;
}

/**
 * Контраст анхааруулга: сонгосон өнгө dark/light хоёуланд харагдах эсэх.
 *  "dark"  — хэт бараан (dark theme дээр алга болно)
 *  "light" — хэт цайвар (light theme дээр алга болно)
 *  null    — асуудалгүй
 */
export function contrastWarning(hex: string): "dark" | "light" | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  // Харьцангуй гэрэлтэлт (WCAG linear luminance)
  const Y =
    0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  if (Y < 0.06) return "dark";
  if (Y > 0.85) return "light";
  return null;
}

/** Regex — сервер талд ч ашиглана (oklch string эсэхийг шалгах). */
export const OKLCH_RE = /^oklch\(\s*[\d.]+\s+[\d.]+\s+[\d.]+\s*\)$/;
