import "server-only";

export type LogFields = Record<string, unknown>;
type Level = "info" | "warn" | "error";

/**
 * Field names whose values are never written: they may hold credentials.
 * A bare `key` is a storage object key, which is safe and useful to log.
 */
const SECRET_KEY =
  /secret|password|token|api_?key|access_?key|private_?key|authorization|cookie/i;
const REDACTED = "[redacted]";
const UNSERIALIZABLE = "[unserializable]";

/**
 * Copies a value into something JSON can hold: errors become plain objects,
 * secret-looking keys are masked, and a value that contains itself is cut.
 *
 * @param ancestors - Objects on the current path, to detect cycles.
 */
function clean(value: unknown, ancestors: object[]): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (typeof value === "bigint") return value.toString();
  if (value === null || typeof value !== "object") return value;
  if (ancestors.includes(value)) return UNSERIALIZABLE;
  const path = [...ancestors, value];
  if (Array.isArray(value)) return value.map((item) => clean(item, path));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_KEY.test(key) ? REDACTED : clean(item, path),
    ]),
  );
}

function write(level: Level, event: string, fields: LogFields = {}): void {
  const body = clean(fields, []) as LogFields;
  const line = JSON.stringify({
    ...body,
    time: new Date().toISOString(),
    level,
    event,
  });
  process.stdout.write(`${line}\n`);
}

/**
 * Server log. Each call writes one JSON line to stdout, which Docker keeps
 * and rotates. Use a stable dotted event name and put details in fields.
 */
export const log = {
  info: (event: string, fields?: LogFields) => write("info", event, fields),
  warn: (event: string, fields?: LogFields) => write("warn", event, fields),
  error: (event: string, fields?: LogFields) => write("error", event, fields),
};
