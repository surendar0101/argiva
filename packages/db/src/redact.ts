/**
 * Keeps the values of database queries out of logs.
 *
 * A failed query's error carries every value it was sent (session tokens, password hashes,
 * encrypted secrets, email addresses, whatever was typed into a form): drizzle-orm writes them into
 * its message, and the postgres.js error behind it holds them in `parameters`, `args`, `query` and
 * the server's own `detail` and `message`. Everything that is logged goes through
 * `redactDatabaseError` first: the web server's console (apps/web instrumentation-node.ts), the
 * sign-in library's logger (apps/web server/auth/auth.ts), and `db:migrate` and `db:seed`.
 *
 * It imports nothing, and recognises errors by their shape, so that any copy of the database
 * libraries is recognised.
 */

const UNCHECKED = '[a log value was removed because it could not be checked]';
const REMOVED = '[removed]';
/** Deeper than any log shows. What lies further down is removed rather than passed on unchecked. */
const MAX_DEPTH = 20;
const MAX_CAUSES = 10;

/** drizzle-orm's message: "Failed query: <text>\nparams: <values>". */
const FAILED_QUERY = 'Failed query: ';
const PARAMS_LINE = /(^|\n)params:(?! \[removed\])/;
const CODE = /^[A-Z0-9_]{1,40}$/;
const SQLSTATE = /^[0-9A-Z]{5}$/;
const SEVERITY = /^(?:ERROR|FATAL|PANIC|WARNING|NOTICE|DEBUG|INFO|LOG)$/;
/** A line of a stack trace: "    at name (file:1:2)". */
const FRAME = /^\s+at .+:\d+:\d+\)?$/;
/** Fields of a driver error whose text can repeat the values of a row. */
const DATABASE_TEXT = ['message', 'detail', 'hint', 'where'] as const;

type Shape = Record<PropertyKey, unknown>;

const isObject = (value: unknown): value is Shape => typeof value === 'object' && value !== null;
const isErrorLike = (value: Shape) => value instanceof Error || Object.prototype.toString.call(value) === '[object Error]';
const has = (value: Shape, key: string) => Object.prototype.hasOwnProperty.call(value, key);

/** A property's value, or undefined if reading it fails. */
function read(value: unknown, key: string): unknown {
  try {
    return isObject(value) ? value[key] : undefined;
  } catch {
    return undefined;
  }
}

/** The value and what caused it, nearest first, stopping at a loop. */
function causes(value: unknown): Shape[] {
  const chain: Shape[] = [];
  for (let current = value; isObject(current) && chain.length < MAX_CAUSES && !chain.includes(current); current = read(current, 'cause')) {
    chain.push(current);
  }
  return chain;
}

/** The short error code (such as 23505 or ECONNREFUSED) of an error or of what caused it. */
export function databaseErrorCode(error: unknown): string | undefined {
  for (const link of causes(error)) {
    const errors = read(link, 'errors');
    for (const candidate of [link, ...(Array.isArray(errors) ? (errors.slice(0, 1) as unknown[]) : [])]) {
      const code = read(candidate, 'code');
      if (typeof code === 'string' && CODE.test(code)) return code;
    }
  }
  return undefined;
}

/** An error of drizzle-orm or of the Postgres driver, or a plain copy of one. */
function isDatabaseError(value: Shape): boolean {
  if (read(value, 'name') === 'PostgresError') return true;
  const severity = read(value, 'severity');
  const code = read(value, 'code');
  if (typeof severity === 'string' && SEVERITY.test(severity) && typeof code === 'string' && SQLSTATE.test(code)) return true;
  const message = read(value, 'message');
  const errorLike = isErrorLike(value);
  if (errorLike && typeof message === 'string' && message.startsWith(FAILED_QUERY)) return true;
  if (typeof read(value, 'query') !== 'string') return false;
  const values = has(value, 'params') ? 'params' : has(value, 'parameters') ? 'parameters' : undefined;
  return values !== undefined && (errorLike || Array.isArray(read(value, values)));
}

/** A rejected address (`new URL`) is kept on its error, password and all. */
const isRejectedAddress = (value: Shape) => read(value, 'code') === 'ERR_INVALID_URL' && typeof read(value, 'input') === 'string';

const textHoldsValues = (text: string) => text.includes(FAILED_QUERY) || PARAMS_LINE.test(text);

/** Cuts the values, and everything after them (they may hold anything), out of a piece of text. */
function redactText(text: string): string {
  const failed = text.indexOf(FAILED_QUERY);
  if (failed !== -1) {
    const rest = text.slice(failed + FAILED_QUERY.length);
    const end = rest.search(/\nparams:/);
    const query = end === -1 ? rest : rest.slice(0, end);
    return `${redactText(text.slice(0, failed))}Database query failed: ${query} (parameters removed)`;
  }
  const params = PARAMS_LINE.exec(text);
  return params ? `${text.slice(0, params.index)}${params[1]}params: ${REMOVED}` : text;
}

/** The frames of a stack trace, without the message above them. */
function frames(error: Shape): string[] {
  const stack = read(error, 'stack');
  if (typeof stack !== 'string') return [];
  const message = read(error, 'message');
  // The message may hold typed text that looks like a frame, so what follows it is taken.
  const at = typeof message === 'string' && message ? stack.indexOf(message) : -1;
  const below = at === -1 ? stack.split('\n').slice(1) : stack.slice(at + (message as string).length).split('\n');
  return below.filter((line) => FRAME.test(line));
}

/** Stands in for a database error: the query's text and the error code, and nothing else of it. */
function replacement(error: Shape): Error {
  const query = causes(error)
    .map((link) => read(link, 'query'))
    .find((text) => typeof text === 'string');
  const message = read(error, 'message');
  const fromMessage =
    typeof message === 'string' && message.startsWith(FAILED_QUERY)
      ? message.slice(FAILED_QUERY.length).split('\nparams:')[0]
      : undefined;
  const text = typeof query === 'string' ? redactText(query) : (fromMessage ?? '(unknown query)');
  const safe = new Error(`Database query failed: ${text} (code ${databaseErrorCode(error) ?? 'unknown'})`);
  safe.stack = [`Error: ${safe.message}`, ...frames(error)].join('\n');
  // Next.js shows this number on the error screen; it is how a report is matched to the log line.
  const digest = read(error, 'digest');
  if (typeof digest === 'string' && /^[\w@-]{1,64}$/.test(digest)) Object.assign(safe, { digest });
  return safe;
}

/** The values a log would show inside this one. */
function children(value: Shape): unknown[] {
  if (ArrayBuffer.isView(value)) return [];
  if (value instanceof Map) return [...(value as Map<unknown, unknown>).entries()].flat();
  if (value instanceof Set) return [...(value as Set<unknown>)];
  const found: unknown[] = [];
  for (const key of Reflect.ownKeys(value)) {
    // Read from the description, so that no getter of an unrelated object is run.
    const property = Reflect.getOwnPropertyDescriptor(value, key);
    if (property && 'value' in property) found.push(property.value);
  }
  if (isErrorLike(value)) found.push(...['message', 'stack', 'cause', 'errors'].map((key) => read(value, key)));
  return found;
}

/** Whether anything reachable from the value has to be changed. Looks at everything once. */
function holdsValues(root: unknown): boolean {
  const seen = new Set<unknown>();
  const waiting: [unknown, number][] = [[root, 0]];
  while (waiting.length > 0) {
    const [value, depth] = waiting.pop()!;
    if (typeof value === 'string') {
      if (textHoldsValues(value)) return true;
      continue;
    }
    if (!isObject(value) || seen.has(value)) continue;
    seen.add(value);
    if (depth > MAX_DEPTH || isDatabaseError(value) || isRejectedAddress(value)) return true;
    for (const child of children(value)) waiting.push([child, depth + 1]);
  }
  return false;
}

/** A copy of the value without any query values. Anything that needs no change is kept as it is. */
function clean(value: unknown, copies: Map<unknown, unknown>, depth: number): unknown {
  if (typeof value === 'string') return textHoldsValues(value) ? redactText(value) : value;
  if (!isObject(value)) return value;
  const known = copies.get(value);
  if (known !== undefined) return known;
  if (depth > MAX_DEPTH) return UNCHECKED;
  if (isDatabaseError(value)) {
    const safe = replacement(value);
    copies.set(value, safe);
    return safe;
  }
  if (!holdsValues(value)) return value;

  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    copies.set(value, copy);
    for (const item of value) copy.push(clean(item, copies, depth + 1));
    return copy;
  }
  if (value instanceof Map) {
    const copy = new Map<unknown, unknown>();
    copies.set(value, copy);
    for (const [key, item] of value as Map<unknown, unknown>) copy.set(clean(key, copies, depth + 1), clean(item, copies, depth + 1));
    return copy;
  }
  if (value instanceof Set) {
    const copy = new Set<unknown>();
    copies.set(value, copy);
    for (const item of value as Set<unknown>) copy.add(clean(item, copies, depth + 1));
    return copy;
  }

  const errorLike = isErrorLike(value);
  const copy: object = errorLike ? new Error() : {};
  Object.setPrototypeOf(copy, Reflect.getPrototypeOf(value));
  copies.set(value, copy);
  for (const key of Reflect.ownKeys(value)) {
    const property = Reflect.getOwnPropertyDescriptor(value, key)!;
    if ('value' in property) {
      const hidden = key === 'input' && isRejectedAddress(value);
      property.value = hidden ? REMOVED : clean(property.value, copies, depth + 1);
    }
    Reflect.defineProperty(copy, key, { ...property, configurable: true });
  }
  if (errorLike) cleanError(value, copy, copies, depth);
  return copy;
}

/** An error that is not the database's own, but holds or repeats something that is. */
function cleanError(original: Shape, copy: object, copies: Map<unknown, unknown>, depth: number): void {
  const set = (key: string, value: unknown) =>
    Reflect.defineProperty(copy, key, { value, writable: true, configurable: true, enumerable: false });
  const message = read(original, 'message');
  let safeMessage = typeof message === 'string' ? redactText(message) : '';
  // The database's own words can repeat a row's values, so they are not repeated from a cause.
  for (const link of causes(original).slice(1)) {
    if (!isDatabaseError(link)) continue;
    for (const field of DATABASE_TEXT) {
      const words = read(link, field);
      if (typeof words === 'string' && words) safeMessage = safeMessage.split(words).join(REMOVED);
    }
  }
  set('message', safeMessage);
  const stack = read(original, 'stack');
  if (typeof stack === 'string') {
    set('stack', typeof message === 'string' && message ? redactText(stack.split(message).join(safeMessage)) : redactText(stack));
  }
  const cause = read(original, 'cause');
  if (cause !== undefined) set('cause', clean(cause, copies, depth + 1));
}

/**
 * The value as it may be logged. A database error becomes
 * `Database query failed: <query text> (code <code>)`, wherever it sits: as a cause, inside objects,
 * arrays or an aggregate error, or as text. Everything unrelated is returned as it was; the value
 * given is never changed. It does not throw: what cannot be checked is not passed on.
 */
export function redactDatabaseError(value: unknown): unknown {
  try {
    return clean(value, new Map(), 0);
  } catch {
    return UNCHECKED;
  }
}
