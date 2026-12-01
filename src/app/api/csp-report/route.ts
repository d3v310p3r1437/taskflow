/**
 * 9.1 (D-47): CSP violation reports (`report-uri` in the strict policy, src/lib/security/csp.ts).
 * Public (browsers send them before / without a session), small, rate limited; each violation is
 * one JSON log line (`csp.violation`) — `docker compose logs app | grep csp.violation`.
 */
import { NextRequest, NextResponse } from "next/server";
import { log } from "@/lib/log";
import { createRateLimiter, parseCspReports } from "@/lib/security/csp-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 16 * 1024;
const allow = createRateLimiter(30, 60_000); // per IP per minute

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allow(ip)) return new NextResponse(null, { status: 429 });

  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim();
  if (!["application/csp-report", "application/reports+json", "application/json"].includes(type)) {
    return new NextResponse(null, { status: 415 });
  }
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES) return new NextResponse(null, { status: 413 });

  let text: string;
  try {
    text = await req.text();
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (text.length > MAX_BYTES) return new NextResponse(null, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  for (const v of parseCspReports(body, req.nextUrl.origin)) log.warn("csp.violation", v);
  return new NextResponse(null, { status: 204 });
}
