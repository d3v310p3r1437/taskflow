/**
 * Fixed-window limiter per key — in-process (single instance, DEPLOYMENT). Returns `true`
 * while the key is within `limit` hits in the current `windowMs` window.
 * Used by /api/csp-report (per IP) and findWord (RM-12, per user).
 */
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
