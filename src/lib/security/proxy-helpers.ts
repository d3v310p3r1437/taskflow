/**
 * `src/proxy.ts`-ийн цэвэр туслахууд (Edge/Node аль алинд, IO-гүй) — тестэд хялбар.
 */

/**
 * Better-Auth-ийн session cookie-ийн нэрс. HTTPS (эсвэл `useSecureCookies`) үед Better-Auth
 * `__Secure-` угтвартай нэр ашигладаг — proxy аль алиныг нь танина.
 */
export const SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

type CookieReader = { get(name: string): { value: string } | undefined };

/** Session cookie байгаа эсэх (зөвхөн байгаа эсэх — бодит шалгалтыг сервер хийнэ). */
export function getSessionCookie(cookies: CookieReader): string | undefined {
  for (const name of SESSION_COOKIE_NAMES) {
    const value = cookies.get(name)?.value;
    if (value) return value;
  }
  return undefined;
}

/**
 * Клиентийн илгээсэн IP header-үүд. Reverse proxy байхгүй тул эдгээрт итгэх үндэсгүй
 * (Better-Auth rate limit-ийг тойрох боломж). Proxy эдгээрийг хасахад Next сервер
 * `x-forwarded-for`-ийг TCP socket-ийн хаягаар (`req.socket.remoteAddress`) дахин бөглөнө
 * (`next/dist/server/base-server.js`: `req.headers['x-forwarded-for'] ??= socket.remoteAddress`).
 *
 * АНХААР: ирээдүйд reverse proxy (nginx г.м.) тавибал энэ хасалтыг унтрааж, Better-Auth-д
 * `advanced.ipAddress.trustedProxies`-ийг тохируулна — эс бөгөөс бүх хэрэглэгч proxy-ийн IP-тэй харагдана.
 */
export const UNTRUSTED_IP_HEADERS = ["x-forwarded-for", "x-real-ip"] as const;

export function stripUntrustedIpHeaders(headers: Headers): Headers {
  for (const h of UNTRUSTED_IP_HEADERS) headers.delete(h);
  return headers;
}
