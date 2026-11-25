/**
 * OPS-003 / D-43: one-line JSON logs for `docker logs` (no new dependency). Fields are for
 * identifiers and context only — never put passwords, tokens, register numbers or message
 * bodies in them. Errors are reduced to name/message/stack.
 *
 *   log.error("action_failed", { action: "createTask" }, err);
 */
type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

function serializeError(err: unknown) {
  if (err instanceof Error) return { name: err.name, message: err.message, stack: err.stack };
  return { message: String(err) };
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
