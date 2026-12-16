// html2canvas 1.4 only parses rgb()/rgba()/hex/named colours. Chrome reports some computed colours in
// their own space — Tailwind v4 alpha classes (`bg-muted/40`) resolve to `oklab(… / 0.4)`, and oklch /
// color() values stay as written — and html2canvas throws on them. Convert those to rgba() first.

/** Colour strings html2canvas can parse as they are. */
const SAFE = /^(rgba?\(|#|transparent$|currentcolor$|inherit$|initial$|none$|$)/i;
/** Colour functions inside longer values (e.g. a border shorthand or a shadow). */
const FN = /(?:oklab|oklch|lab|lch|hwb|color)\([^()]*\)/gi;

/** Paints one pixel to read any CSS colour back as rgba() (browser only). */
export function canvasColorResolver(): (color: string) => string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return (color) => {
    if (!ctx) return color;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "black";
    ctx.fillStyle = color; // an unparsable value leaves the previous fill
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
  };
}

/** Returns a cached converter: values html2canvas reads are kept, other colour functions become rgba(). */
export function makeCanvasSafeColor(resolve: (color: string) => string): (value: string) => string {
  const cache = new Map<string, string>();
  const one = (fn: string) => {
    let out = cache.get(fn);
    if (out === undefined) { out = resolve(fn); cache.set(fn, out); }
    return out;
  };
  return (value) => {
    const v = value.trim();
    if (SAFE.test(v)) return value;
    return value.replace(FN, one);
  };
}
