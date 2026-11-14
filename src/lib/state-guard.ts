/**
 * Guarded state transitions (race / TOCTOU, phase 4.0).
 *
 * A status change must be a single conditional UPDATE: `WHERE id = ? AND status IN (<allowed>)`
 * with `.returning()`. If another request changed the row in between, 0 rows come back and the
 * action reports a stale state instead of silently overwriting (lost update).
 *
 *   const rows = await tx.update(tasks).set({ status: "done" })
 *     .where(and(eq(tasks.id, id), inArray(tasks.status, ["submitted"]))).returning({ id: tasks.id });
 *   expectTransitioned(rows);
 *
 * Not a server module: no DB imports, so it is unit-testable and usable from pure rule files.
 */

export const STALE_STATE_MESSAGE =
  "Энэ бичлэгийн төлөв өөрчлөгдсөн байна. Хуудсаа шинэчлээд дахин оролдоно уу.";

/** Expected outcome (another user acted first) — its message is shown to the user, not logged. */
export class StaleStateError extends Error {
  constructor(message: string = STALE_STATE_MESSAGE) {
    super(message);
    this.name = "StaleStateError";
  }
}

/** Returns the first updated row; throws StaleStateError when the guarded UPDATE matched nothing. */
export function expectTransitioned<T>(rows: readonly T[], message?: string): T {
  if (rows.length === 0) throw new StaleStateError(message);
  return rows[0];
}

export function isStaleStateError(err: unknown): err is StaleStateError {
  return err instanceof Error && err.name === "StaleStateError";
}

/**
 * Runs a guarded mutation; a StaleStateError becomes `{ ok: false, error }` (an ActionResult
 * shape), any other error propagates.
 */
export async function staleAsResult<T>(
  fn: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    if (isStaleStateError(err)) return { ok: false, error: err.message };
    throw err;
  }
}
