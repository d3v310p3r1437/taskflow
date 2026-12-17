import { createHmac, timingSafeEqual } from "node:crypto";

export const QR_WINDOW_MS = 30_000;

export function currentWindow(now: Date): number {
  return Math.floor(now.getTime() / QR_WINDOW_MS);
}

export function qrToken(secret: string, orgId: string, window: number): string {
  return createHmac("sha256", secret)
    .update(`${orgId}:${window}`)
    .digest("base64url")
    .slice(0, 16);
}

/** Valid for the current or the previous 30s window. */
export function verifyQrToken(secret: string, orgId: string, token: string, now: Date): boolean {
  if (typeof token !== "string" || token.length !== 16) return false;
  const w = currentWindow(now);
  const given = Buffer.from(token);
  return [w, w - 1].some((win) => {
    const expected = Buffer.from(qrToken(secret, orgId, win));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}
