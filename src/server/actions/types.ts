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
