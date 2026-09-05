"use client";

import { useState, useEffect } from "react";

// Tailwind-ийн `sm` breakpoint (640px)-тэй тэнцүүлнэ — үүнээс нарийн бол mobile гэж үзнэ.
const MOBILE_BREAKPOINT = 640;

/**
 * Mobile viewport (< 640px) эсэхийг матч хийнэ. SSR/эхний render-д `false`
 * буцаана (recharts зэрэг client-only хэмжилт учир hydration mismatch үүсэхгүй).
 * Голчлон recharts тэнхлэгийн шошго (fontSize/angle/interval) mobile дээр
 * давхцахаас сэргийлж fallback тохиргоо сонгоход ашиглана.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    setIsMobile(mql.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  return isMobile;
}
