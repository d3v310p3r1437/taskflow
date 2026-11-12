/**
 * CHAT-007: an open SSE stream outlives the request that authorized it. Re-check the session on a
 * timer and end the stream once the user is deactivated or the session is revoked.
 * Pure (no DB import) so it can be unit-tested; the DB check lives in ./stream-session.ts.
 */
export const STREAM_SESSION_CHECK_MS = 30_000;

/**
 * Runs `check` every `intervalMs`; when it resolves false, stops and calls `onInvalid` once.
 * A thrown check (e.g. a DB hiccup) keeps the stream and retries on the next tick.
 * Returns a stop function (idempotent) for the stream's own cleanup.
 */
export function startStreamSessionWatch(
  check: () => Promise<boolean>,
  onInvalid: () => void,
  intervalMs: number = STREAM_SESSION_CHECK_MS,
): () => void {
  let stopped = false;
  let running = false;
  const stop = () => {
    stopped = true;
    clearInterval(timer);
  };
  const timer = setInterval(async () => {
    if (stopped || running) return;
    running = true;
    try {
      const ok = await check();
      if (!ok && !stopped) {
        stop();
        onInvalid();
      }
    } catch (err) {
      console.error("[sse] session re-check failed", err);
    } finally {
      running = false;
    }
  }, intervalMs);
  return stop;
}
