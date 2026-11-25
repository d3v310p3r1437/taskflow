import { log } from "@/lib/log";
/** Shared types and utilities for Server Actions. Not a "use server" file. */

export type FieldErrors = Record<string, string>;

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: FieldErrors; isWarning?: boolean };

/** Map the first message per field from Zod issues into a plain object.
 *  Zod v4 paths are PropertyKey[] (may include symbols) — filter to string/number only. */
export function zodFieldErrors(
  issues: { path: PropertyKey[]; message: string }[]
): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path
      .filter((p): p is string | number => typeof p === "string" || typeof p === "number")
      .join(".");
    if (key && !result[key]) result[key] = issue.message;
  }
  return result;
}

/** AuthError (UNAUTHENTICATED / FORBIDDEN) and StaleStateError (`src/lib/state-guard.ts`) are expected outcomes. */
function isExpectedError(err: Error): boolean {
  return err.name === "AuthError" || err.name === "StaleStateError";
}

/**
 * User-facing message for a caught error: an AuthError (UNAUTHENTICATED / FORBIDDEN) carries a
 * Mongolian message meant for the user; anything else gets the generic fallback (internal
 * `err.message` is never returned). Duck-typed so this file stays free of server imports.
 */
export function actionErrorMessage(err: unknown, fallback = "Алдаа гарлаа. Дахин оролдоно уу."): string {
  if (err instanceof Error && isExpectedError(err) && err.message) return err.message;
  return fallback;
}

/**
 * Server-side log for an unexpected error caught in a Server Action (CODE-002): the real error
 * goes to the log, the user gets `actionErrorMessage(err)`. AuthError is an expected outcome — not logged.
 */
export function logActionError(action: string, err: unknown): void {
  if (err instanceof Error && isExpectedError(err)) return;
  log.error("action_failed", { action }, err); // OPS-003: JSON line for docker logs
}
