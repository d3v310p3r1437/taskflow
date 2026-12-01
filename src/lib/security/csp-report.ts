/**
 * 9.1 (D-47): normalise browser CSP violation reports into a small, PII-free log record.
 * Accepts the legacy `report-uri` body (`{"csp-report": {...}}`, application/csp-report) and the
 * Reporting API body (`[{type:"csp-violation", body:{...}}]`, application/reports+json).
 * Only paths / origins are kept — never query strings (tokens, search terms) or sample code.
 */

export type CspViolation = {
  directive: string;
  blocked: string;   // "inline" | "eval" | origin (https://host) | "self" | "other"
  page: string;      // pathname of the document
  source?: string;   // pathname of the script that triggered it
  line?: number;
  disposition?: string; // "report" | "enforce"
};

function pathOf(url: unknown): string | undefined {
  if (typeof url !== "string" || !url) return undefined;
  try {
    return new URL(url, "http://local").pathname.slice(0, 200);
  } catch {
    return undefined;
  }
}

function blockedOf(uri: unknown, selfOrigin: string | undefined): string {
  if (typeof uri !== "string" || !uri) return "other";
  if (uri === "inline" || uri === "eval" || uri === "wasm-eval") return uri;
  try {
    const u = new URL(uri);
    if (selfOrigin && u.origin === selfOrigin) return "self";
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : u.protocol.replace(":", "");
  } catch {
    return uri.slice(0, 40).replace(/[^a-z-]/gi, "") || "other";
  }
}

type RawReport = Record<string, unknown>;

function one(r: RawReport, selfOrigin: string | undefined): CspViolation | null {
  const directive = String(r["effective-directive"] ?? r.effectiveDirective ?? r["violated-directive"] ?? r.violatedDirective ?? "")
    .split(" ")[0]
    .slice(0, 40);
  if (!directive) return null;
  const page = pathOf(r["document-uri"] ?? r.documentURL ?? r.documentUri) ?? "?";
  const line = Number(r["line-number"] ?? r.lineNumber);
  return {
    directive,
    blocked: blockedOf(r["blocked-uri"] ?? r.blockedURL ?? r.blockedUri, selfOrigin),
    page,
    source: pathOf(r["source-file"] ?? r.sourceFile),
    line: Number.isFinite(line) && line > 0 ? line : undefined,
    disposition: typeof r.disposition === "string" ? r.disposition.slice(0, 10) : undefined,
  };
}

/** Parsed violations (max 10 per request), or [] for anything that is not a CSP report. */
export function parseCspReports(body: unknown, selfOrigin?: string): CspViolation[] {
  const out: CspViolation[] = [];
  const push = (r: unknown) => {
    if (out.length >= 10 || !r || typeof r !== "object") return;
    const v = one(r as RawReport, selfOrigin);
    if (v) out.push(v);
  };
  if (Array.isArray(body)) {
    for (const item of body) {
      if (item && typeof item === "object" && (item as RawReport).type === "csp-violation") push((item as RawReport).body);
    }
  } else if (body && typeof body === "object" && "csp-report" in (body as RawReport)) {
    push((body as RawReport)["csp-report"]);
  }
  return out;
}

/** Fixed-window limiter per key (in-process; one instance — DEPLOYMENT). */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { n: number; start: number }>();
  return (key: string, now = Date.now()): boolean => {
    const h = hits.get(key);
    if (!h || now - h.start >= windowMs) {
      if (hits.size > 5000) hits.clear(); // bounded memory
      hits.set(key, { n: 1, start: now });
      return true;
    }
    h.n++;
    return h.n <= limit;
  };
}
