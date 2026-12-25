import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie, stripUntrustedIpHeaders } from "@/lib/security/proxy-helpers";
import { CSP_REPORT_PATH, cspHeaderName, cspMode, generateNonce, strictCsp } from "@/lib/security/csp";

const PUBLIC_PATHS = [
  "/login",
  "/api/auth",
  "/api/health", // OPS-003: Docker healthcheck (no session, up/down only)
  CSP_REPORT_PATH, // 9.1: browsers post CSP violations without (or before) a session
  "/uploads/avatars/",
  "/uploads/logos/",
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  const sessionToken = getSessionCookie(request.cookies);

  if (!isPublic && !sessionToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // No cookie-based bounce away from /login: see src/app/(auth)/login/layout.tsx.

  // Expose the current pathname to Server Components / layouts (Next.js does not
  // provide it natively). Read via headers().get("x-pathname"). Edge-safe — no
  // auth/DB access here, only a header pass-through. Used by the compliance gate
  // in (guarded)/layout.tsx to allow /quiz paths while blocking everything else.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  // Rate-limit IP (3.8): a client-sent X-Forwarded-For is untrusted (no reverse proxy). Dropping
  // it makes Next refill it from the TCP socket address, which Better-Auth then keys on.
  stripUntrustedIpHeaders(requestHeaders);

  // 9.1 (D-47): strict CSP with a per-request nonce. Next reads the nonce from the REQUEST CSP
  // header and stamps its inline scripts; the root layout passes `x-nonce` to next-themes.
  const nonce = generateNonce();
  const header = cspHeaderName(cspMode(process.env.CSP_MODE));
  const policy = strictCsp({ nonce, dev: process.env.NODE_ENV !== "production" });
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set(header, policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(header, policy);
  return response;
}

export const config = {
  // `/api/auth` now runs through the proxy so its X-Forwarded-For is stripped (rate limit).
  // `/api/uploads` is skipped: a proxied request body is buffered and cut at 10MB
  // (`proxyClientMaxBodySize`); that route checks the session itself before reading the body.
  // PWA files are fetched without a session (the manifest even without cookies) and hold no data.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/uploads|icons/|manifest\\.webmanifest$|sw\\.js$|offline\\.html$).*)"],
};
