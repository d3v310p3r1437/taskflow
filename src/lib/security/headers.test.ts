import { describe, it, expect } from "vitest";
import { securityHeaders, reportOnlyCsp, enforcedCsp, PERMISSIONS_POLICY } from "./headers";

const get = (dev: boolean) => Object.fromEntries(securityHeaders({ dev }).map((h) => [h.key, h.value]));

describe("security headers (OPS-005 / PLAT-005)", () => {
  it("үндсэн header-үүд", () => {
    const h = get(false);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Permissions-Policy"]).toBe(PERMISSIONS_POLICY);
    for (const f of ["camera=()", "microphone=()", "geolocation=()"]) expect(PERMISSIONS_POLICY).toContain(f);
  });

  it("HSTS / upgrade-insecure-requests байхгүй (production нь LAN HTTP)", () => {
    const h = get(false);
    expect(h["Strict-Transport-Security"]).toBeUndefined();
    expect(Object.values(h).join(" ")).not.toContain("upgrade-insecure-requests");
  });

  it("enforced CSP: clickjacking/base/form", () => {
    expect(enforcedCsp()).toBe("frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  });

  it("report-only CSP: production-д unsafe-eval/ws байхгүй, dev-д байна", () => {
    expect(reportOnlyCsp({ dev: false })).not.toContain("unsafe-eval");
    expect(reportOnlyCsp({ dev: false })).not.toContain("ws:");
    expect(reportOnlyCsp({ dev: true })).toContain("'unsafe-eval'");
    expect(reportOnlyCsp({ dev: true })).toContain("ws:");
    expect(reportOnlyCsp({ dev: false })).toContain("object-src 'none'");
  });
});
