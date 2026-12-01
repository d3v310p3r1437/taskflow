import { describe, expect, it } from "vitest";
import { CSP_REPORT_PATH, cspHeaderName, cspMode, generateNonce, strictCsp } from "./csp";

describe("strict CSP (9.1 / D-47)", () => {
  it("nonce: 128-bit base64, different every time", () => {
    const a = generateNonce();
    const b = generateNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(a).not.toBe(b);
  });

  it("script-src: nonce + strict-dynamic, no unsafe-inline; production without unsafe-eval / ws", () => {
    const nonce = generateNonce();
    const p = strictCsp({ nonce, dev: false });
    const script = p.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain(`'nonce-${nonce}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("unsafe-inline");
    expect(p).not.toContain("unsafe-eval");
    expect(p).not.toContain("ws:");
    for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", `report-uri ${CSP_REPORT_PATH}`]) {
      expect(p).toContain(d);
    }
  });

  it("dev adds unsafe-eval and websockets (HMR)", () => {
    const p = strictCsp({ nonce: generateNonce(), dev: true });
    expect(p).toContain("'unsafe-eval'");
    expect(p).toContain("ws:");
  });

  it("rejects a malformed nonce (header injection)", () => {
    expect(() => strictCsp({ nonce: "x'; script-src *", dev: false })).toThrow();
  });

  it("mode: report by default, enforce only when asked", () => {
    expect(cspMode(undefined)).toBe("report");
    expect(cspMode("yes")).toBe("report");
    expect(cspMode("enforce")).toBe("enforce");
    expect(cspHeaderName("report")).toBe("Content-Security-Policy-Report-Only");
    expect(cspHeaderName("enforce")).toBe("Content-Security-Policy");
  });
});
