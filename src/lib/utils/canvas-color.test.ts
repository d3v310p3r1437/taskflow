import { describe, it, expect, vi } from "vitest";
import { makeCanvasSafeColor } from "./canvas-color";

describe("makeCanvasSafeColor (html2canvas-safe colours)", () => {
  it("keeps rgb/hex/keywords, converts oklab/oklch/color() and caches", () => {
    const resolve = vi.fn((c: string) => `rgba(1, 2, 3, ${c.includes("/ 0.4") ? 0.4 : 1})`);
    const safe = makeCanvasSafeColor(resolve);
    expect(safe("rgb(255, 255, 255)")).toBe("rgb(255, 255, 255)");
    expect(safe("rgba(0, 0, 0, 0)")).toBe("rgba(0, 0, 0, 0)");
    expect(safe("#fff")).toBe("#fff");
    expect(safe("transparent")).toBe("transparent");
    expect(safe("")).toBe("");
    expect(safe("oklab(0.62 0.03 -0.18 / 0.4)")).toBe("rgba(1, 2, 3, 0.4)");
    expect(safe("oklch(0.7 0.1 250)")).toBe("rgba(1, 2, 3, 1)");
    expect(safe("color(srgb 1 0 0)")).toBe("rgba(1, 2, 3, 1)");
    expect(safe("oklab(0.62 0.03 -0.18 / 0.4)")).toBe("rgba(1, 2, 3, 0.4)");
    expect(resolve).toHaveBeenCalledTimes(3); // the repeat came from the cache
  });

  it("converts colour functions inside a longer value", () => {
    const safe = makeCanvasSafeColor(() => "rgba(9, 9, 9, 1)");
    expect(safe("0px 1px 2px oklch(0.5 0 0)")).toBe("0px 1px 2px rgba(9, 9, 9, 1)");
  });
});
