/**
 * Field-error helpers shared by Server Actions and client forms (RM-18). Client-safe: no server imports.
 * Server: `zodFieldErrors(parsed.error.issues)` → `ActionResult.fieldErrors`.
 * Client (forms without react-hook-form): `checkFields(schema, values)` with the action's own schema
 * before calling it — the same messages show inline without a round trip; the server still validates.
 * Show them with `showClientErrors` (components/shared/form/client-errors.ts).
 */
import type { z } from "zod";

export type FieldErrors = Record<string, string>;

/** Map the first message per field from Zod issues into a plain object.
 *  Zod v4 paths are PropertyKey[] (may include symbols) — filter to string/number only. */
export function zodFieldErrors(issues: { path: PropertyKey[]; message: string }[]): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path
      .filter((p): p is string | number => typeof p === "string" || typeof p === "number")
      .join(".");
    if (key && !result[key]) result[key] = issue.message;
  }
  return result;
}

/**
 * Validate `values` with `schema`. Returns field errors (keyed like the server's `fieldErrors`) or null.
 * An issue without a field path (a form-level `refine`) is returned under "_form".
 */
export function checkFields(schema: z.ZodType, values: unknown): FieldErrors | null {
  const parsed = schema.safeParse(values);
  if (parsed.success) return null;
  const errors = zodFieldErrors(parsed.error.issues);
  if (Object.keys(errors).length === 0) errors._form = parsed.error.issues[0]?.message ?? "Мэдээлэл буруу байна.";
  return errors;
}

