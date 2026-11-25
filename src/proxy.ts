import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie, stripUntrustedIpHeaders } from "@/lib/security/proxy-helpers";

const PUBLIC_PATHS = [
  "/login",
  "/api/auth",
  "/api/health", // OPS-003: Docker healthcheck (no session, up/down only)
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
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  // `/api/auth` now runs through the proxy so its X-Forwarded-For is stripped (rate limit).
  // `/api/uploads` is skipped: a proxied request body is buffered and cut at 10MB
  // (`proxyClientMaxBodySize`); that route checks the session itself before reading the body.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/uploads).*)"],
};
