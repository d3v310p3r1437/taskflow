/**
 * THEME_TOKENS §5: derive per-mode brand colors from an org's brand hex.
 * The brand drives --primary/--ring only. Lightness is shifted (hue/saturation kept) until the color
 * reaches ≥4.5:1 against that mode's --background, so links/active nav stay readable in both modes.
 */
import { contrastRatio, formatHsl, hexToRgb, hslToRgb, parseHslTriplet, rgbToHsl, type Rgb } from "./contrast";

// Must match --background in src/app/globals.css (:root / .dark); a unit test keeps them in sync.
export const LIGHT_BACKGROUND = "220 20% 97%";
export const DARK_BACKGROUND = "224 20% 10%";
const WHITE = "0 0% 100%";
const NEAR_BLACK = "224 20% 10%";
const MIN_CONTRAST = 4.5;

export interface BrandModeColors {
  /** "H S% L%" for --primary */
  color: string;
  /** "H S% L%" for --primary-foreground */
  foreground: string;
}

export interface BrandPalette {
  light: BrandModeColors;
  dark: BrandModeColors;
}

function shift([rawH, rawS, l]: [number, number, number], bg: Rgb, direction: -1 | 1): string {
  // Work in the rounded values that end up in the CSS string, so the check holds for what ships.
  const h = Math.round(rawH);
  const s = Math.round(rawS);
  let lightness = Math.round(l);
  while (lightness >= 0 && lightness <= 100 && contrastRatio(hslToRgb(h, s, lightness), bg) < MIN_CONTRAST) {
    lightness += direction;
  }
  return formatHsl(h, s, Math.max(0, Math.min(100, lightness)));
}

function foregroundFor(color: string): string {
  const c = parseHslTriplet(color);
  return contrastRatio(c, parseHslTriplet(WHITE)) >= contrastRatio(c, parseHslTriplet(NEAR_BLACK)) ? WHITE : NEAR_BLACK;
}

export function deriveBrandPalette(hex: string | null | undefined): BrandPalette | null {
  const rgb = hex ? hexToRgb(hex) : null;
  if (!rgb) return null;
  const hsl = rgbToHsl(rgb);
  const light = shift(hsl, parseHslTriplet(LIGHT_BACKGROUND), -1);
  const dark = shift(hsl, parseHslTriplet(DARK_BACKGROUND), 1);
  return {
    light: { color: light, foreground: foregroundFor(light) },
    dark: { color: dark, foreground: foregroundFor(dark) },
  };
}
