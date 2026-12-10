import { log } from "@/lib/log";
/** Shared types and utilities for Server Actions. Not a "use server" file. */

// RM-18: defined client-safe in lib/validators so non-RHF forms can reuse them.
import type { FieldErrors } from "@/lib/validators/field-errors";
export { zodFieldErrors, type FieldErrors } from "@/lib/validators/field-errors";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: FieldErrors; isWarning?: boolean };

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
