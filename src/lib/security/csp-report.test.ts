import { describe, expect, it } from "vitest";
import { createRateLimiter, parseCspReports } from "./csp-report";

const SELF = "http://localhost:3000";

describe("CSP report parsing (9.1)", () => {
  it("legacy report-uri body → path only, no query string", () => {
    const v = parseCspReports({
      "csp-report": {
        "document-uri": "http://localhost:3000/hr/abc?token=secret&q=name",
        "violated-directive": "script-src-elem",
        "effective-directive": "script-src-elem",
        "blocked-uri": "inline",
        "source-file": "http://localhost:3000/_next/static/chunks/x.js?v=1",
        "line-number": 12,
        disposition: "report",
      },
    }, SELF);
    expect(v).toEqual([{ directive: "script-src-elem", blocked: "inline", page: "/hr/abc", source: "/_next/static/chunks/x.js", line: 12, disposition: "report" }]);
    expect(JSON.stringify(v)).not.toContain("secret");
  });

  it("Reporting API body; external origin kept as origin only; same origin → self", () => {
    const v = parseCspReports([
      { type: "csp-violation", body: { documentURL: "http://localhost:3000/feed", effectiveDirective: "img-src", blockedURL: "https://evil.example/p.png?x=1" } },
      { type: "csp-violation", body: { documentURL: "http://localhost:3000/feed", effectiveDirective: "connect-src", blockedURL: "http://localhost:3000/api/x" } },
      { type: "deprecation", body: { id: "x" } },
    ], SELF);
    expect(v.map((x) => x.blocked)).toEqual(["https://evil.example", "self"]);
  });

  it("ignores non-reports and caps at 10", () => {
    expect(parseCspReports({ hello: 1 })).toEqual([]);
    expect(parseCspReports(null)).toEqual([]);
    const many = Array.from({ length: 50 }, () => ({ type: "csp-violation", body: { effectiveDirective: "img-src", documentURL: "/x" } }));
    expect(parseCspReports(many)).toHaveLength(10);
  });

  it("rate limiter: fixed window per key", () => {
    const allow = createRateLimiter(2, 1000);
    expect([allow("a", 0), allow("a", 1), allow("a", 2), allow("b", 2), allow("a", 1001)]).toEqual([true, true, false, true, true]);
  });
});
