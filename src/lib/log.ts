/**
 * OPS-003 / D-43: one-line JSON logs for `docker logs` (no new dependency). Fields are for
 * identifiers and context only — never put passwords, tokens, register numbers or message
 * bodies in them. Errors keep name/message/stack, the Postgres code/constraint and the cause chain.
 *
 *   log.error("action_failed", { action: "createTask" }, err);
 */
type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

type SerializedError = { name?: string; message: string; code?: string; constraint?: string; stack?: string; cause?: SerializedError };

/**
 * Keeps the cause chain and the Postgres code/constraint (drizzle wraps driver errors in
 * DrizzleQueryError, whose own message is "Failed query: … params: …"). Bound parameters are
 * cut from that message — they can carry personal data.
 */
function serializeError(err: unknown, depth = 0): SerializedError {
  if (!(err instanceof Error)) return { message: String(err) };
  const e = err as Error & { code?: unknown; constraint_name?: unknown; constraint?: unknown };
  const out: SerializedError = {
    name: e.name,
    message: e.message.replace(/\nparams:[\s\S]*$/, "\nparams: [redacted]"),
    stack: depth === 0 ? e.stack : undefined,
  };
  if (typeof e.code === "string") out.code = e.code;
  const constraint = e.constraint_name ?? e.constraint;
  if (typeof constraint === "string") out.constraint = constraint;
  if (e.cause !== undefined && depth < 3) out.cause = serializeError(e.cause, depth + 1);
  return out;
}

function write(level: Level, event: string, fields?: Fields, err?: unknown) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
    ...(err === undefined ? {} : { error: serializeError(err) }),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields, err?: unknown) => write("warn", event, fields, err),
  error: (event: string, fields?: Fields, err?: unknown) => write("error", event, fields, err),
};
