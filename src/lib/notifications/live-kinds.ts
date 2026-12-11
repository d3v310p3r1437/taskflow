/**
 * Signal kinds shared by the server (sender) and the client (listeners). No "use client": the
 * server imports these too.
 *
 * Data-change signals that are not notifications (no row, no bell) use kind `live:<topic>`; they are
 * sent with `signalLive` (src/lib/live-signal.ts) for pages that must show others' edits at once.
 */
export const LIVE_PREFIX = "live:";
export const isNotificationKind = (kind: string) => !kind.startsWith(LIVE_PREFIX);

/** Pages of the planning module (RM-01a) refresh on any plan / item / report change they are part of. */
export const PLAN_LIVE_KINDS: ReadonlySet<string> = new Set(["live:plan", "plan"]);
