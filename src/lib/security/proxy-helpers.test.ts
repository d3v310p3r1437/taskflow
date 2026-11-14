import { describe, it, expect } from "vitest";
import { getSessionCookie, stripUntrustedIpHeaders } from "./proxy-helpers";

const jar = (c: Record<string, string>) => ({
  get: (n: string) => (n in c ? { value: c[n]! } : undefined),
});

describe("proxy helpers", () => {
  it("session cookie: энгийн ба __Secure- нэрийг хоёуланг таньна", () => {
    expect(getSessionCookie(jar({ "better-auth.session_token": "a" }))).toBe("a");
    expect(getSessionCookie(jar({ "__Secure-better-auth.session_token": "b" }))).toBe("b");
    expect(getSessionCookie(jar({ other: "x" }))).toBeUndefined();
    expect(getSessionCookie(jar({ "better-auth.session_token": "" }))).toBeUndefined();
  });

  it("клиентийн X-Forwarded-For / X-Real-IP-г хасна (Next socket хаягаар дахин бөглөнө)", () => {
    const h = new Headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8", "x-pathname": "/a" });
    stripUntrustedIpHeaders(h);
    expect(h.has("x-forwarded-for")).toBe(false);
    expect(h.has("x-real-ip")).toBe(false);
    expect(h.get("x-pathname")).toBe("/a");
  });
});
