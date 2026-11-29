import { DrizzleQueryError } from 'drizzle-orm/errors';
import { inspect } from 'node:util';
import { describe, expect, test } from 'vitest';
import { databaseErrorCode, redactDatabaseError } from './redact';

/** Values that must never reach a log. */
const SECRETS = [
  'secret-session-token',
  'scrypt-password-hash',
  'someone@example.com',
  'row-value-in-detail',
  'row-value-in-message',
];
const [TOKEN, HASH, EMAIL, DETAIL, IN_MESSAGE] = SECRETS as [string, string, string, string, string];

const QUERY = 'update "accounts" set "password" = $1 where "token" = $2';

/** As postgres.js 4 builds one: the server's fields assigned, the query and parameters hidden. */
class PostgresError extends Error {
  constructor(fields: Record<string, unknown>) {
    super(fields.message as string);
    this.name = 'PostgresError';
    Object.assign(this, fields);
  }
}

function postgresError(): Error {
  const error = new PostgresError({
    message: `invalid input syntax for type uuid: "${IN_MESSAGE}"`,
    severity: 'ERROR',
    code: '23505',
    detail: `Key (email)=(${DETAIL}) already exists.`,
    where: `row ${DETAIL}`,
  });
  Object.defineProperties(error, {
    query: { value: QUERY, enumerable: false },
    parameters: { value: [HASH, TOKEN], enumerable: false },
    args: { value: [HASH, TOKEN], enumerable: false },
  });
  return error;
}

const queryError = (params: unknown[] = [HASH, TOKEN, EMAIL], cause: Error = postgresError()) =>
  new DrizzleQueryError(QUERY, params, cause);

/** Everything a log could show of a value, hidden properties included. */
const shown = (value: unknown) =>
  `${inspect(value, { depth: 30, showHidden: true, breakLength: Infinity, maxStringLength: Infinity, maxArrayLength: Infinity })}\n${
    value instanceof Error ? `${value.message}\n${value.stack}` : ''
  }`;

function expectNoSecrets(value: unknown) {
  const text = shown(value);
  for (const secret of SECRETS) expect(text).not.toContain(secret);
  expect(text).not.toMatch(/params: (?!\[removed\])/);
}

describe('redactDatabaseError', () => {
  test('the test values really would be logged as they are', () => {
    const text = shown(queryError());
    for (const secret of SECRETS) expect(text).toContain(secret);
  });

  test('replaces a failed query with the query text and the code, and nothing else', () => {
    const original = queryError();
    const result = redactDatabaseError(original) as Error;

    expect(result).toBeInstanceOf(Error);
    expect(result.message).toBe(`Database query failed: ${QUERY} (code 23505)`);
    for (const name of ['params', 'parameters', 'query', 'detail', 'args', 'cause', 'where']) {
      expect(Object.getOwnPropertyNames(result)).not.toContain(name);
    }
    expectNoSecrets(result);
    expect(result.stack).toContain(`Error: Database query failed: ${QUERY} (code 23505)\n    at `);
    expect(result.stack).toContain('redact.test.ts');
    expect(original.message).toContain(HASH);
  });

  test('keeps stack frames, never lines of a parameter that look like frames', () => {
    const result = redactDatabaseError(queryError([`typed\n    at ${EMAIL} (/x.js:1:1)`])) as Error;

    expectNoSecrets(result);
    expect(result.stack).toContain('redact.test.ts');
  });

  test('keeps the digest that matches the log line to the screen', () => {
    const original = Object.assign(queryError(), { digest: '2913881234' });

    expect(redactDatabaseError(original)).toMatchObject({ digest: '2913881234' });
  });

  test('replaces an error from the database driver that nothing wrapped', () => {
    const result = redactDatabaseError(postgresError()) as Error;

    expect(result.message).toBe(`Database query failed: ${QUERY} (code 23505)`);
    expectNoSecrets(result);
  });

  test('replaces a connection error that carries the query and its parameters', () => {
    const connection = Object.assign(new Error('write CONNECTION_CLOSED db:5432'), { code: 'CONNECTION_CLOSED' });
    Object.defineProperties(connection, { query: { value: QUERY }, parameters: { value: [TOKEN] } });
    const result = redactDatabaseError(connection) as Error;

    expect(result.message).toBe(`Database query failed: ${QUERY} (code CONNECTION_CLOSED)`);
    expectNoSecrets(result);
  });

  test('replaces a plain copy of the driver’s fields', () => {
    const copy = { ...postgresError(), message: IN_MESSAGE };
    const spread = { ...queryError() };

    expectNoSecrets(redactDatabaseError(copy));
    expectNoSecrets(redactDatabaseError(spread));
  });

  test('walks the causes, keeping an unrelated error’s message and stack', () => {
    const outer = new TypeError('Could not save the change', { cause: new Error('while writing', { cause: queryError() }) });
    const result = redactDatabaseError(outer) as Error;

    expect(result).toBeInstanceOf(TypeError);
    expect(result.message).toBe('Could not save the change');
    expect(result.stack).toBe(outer.stack);
    expect((result.cause as Error).message).toBe('while writing');
    expect(((result.cause as Error).cause as Error).message).toContain('Database query failed:');
    expectNoSecrets(result);
    expect(shown(outer)).toContain(HASH);
  });

  test('takes the database’s own words out of a message that repeats them', () => {
    const cause = postgresError();
    const outer = new Error(`Save failed: ${cause.message}`, { cause });
    const result = redactDatabaseError(outer) as Error;

    expect(result.message).toContain('Save failed:');
    expectNoSecrets(result);
  });

  test.each([
    ['a failed query’s message', `Failed query: ${QUERY}\nparams: ${HASH},${TOKEN}`],
    ['a longer sentence holding one', `An error: Failed query: ${QUERY}\nparams: ${EMAIL}\n    at x (/y.js:1:1)\n${TOKEN}`],
    ['a line of parameters alone', `something\nparams: ${TOKEN}`],
    ['parameters at the start', `params: ${TOKEN}`],
  ])('cuts the parameters out of text: %s', (_what, text) => {
    const result = redactDatabaseError(text) as string;

    expectNoSecrets(result);
    if (text.includes('Failed query')) expect(result).toContain(`Database query failed: ${QUERY}`);
  });

  test('redacts an error that only repeats a failed query in its message', () => {
    const result = redactDatabaseError(new Error(queryError().message)) as Error;

    expectNoSecrets(result);
    expect(result.message).toContain(QUERY);
  });

  test('finds errors nested in objects, arrays, maps and sets, without changing the originals', () => {
    const error = queryError();
    const value = {
      list: [1, { error }],
      map: new Map([['a', error]]),
      set: new Set([error.message]),
      [Symbol('hidden')]: error,
      untouched: { n: 1 },
    };
    const result = redactDatabaseError(value) as typeof value;

    expectNoSecrets(result);
    expect(result.untouched).toBe(value.untouched);
    expect(result.list[0]).toBe(1);
    expect(value.list).toEqual([1, { error }]);
    expect(shown(value)).toContain(HASH);
  });

  test('redacts inside an aggregate error and keeps its other errors', () => {
    const unrelated = new Error('disk full');
    const result = redactDatabaseError(new AggregateError([queryError(), unrelated], 'two problems')) as AggregateError;

    expect(result.message).toBe('two problems');
    expect(result.errors[1]).toBe(unrelated);
    expectNoSecrets(result);
  });

  test('copes with cycles', () => {
    const error = queryError();
    const loop: Record<string, unknown> = { error };
    loop.self = loop;
    const circular = new Error('circular') as Error & { cause?: unknown; context?: unknown };
    circular.cause = circular;
    circular.context = [loop, circular];
    const result = redactDatabaseError(circular) as typeof circular;

    expect(result.message).toBe('circular');
    expect(result.cause).toBe(result);
    expectNoSecrets(result);

    const selfCaused = queryError();
    selfCaused.cause = selfCaused;
    expectNoSecrets(redactDatabaseError(selfCaused));
  });

  test('hands back everything unrelated exactly as it was', () => {
    const values: unknown[] = [
      undefined,
      null,
      0,
      10n,
      false,
      '',
      'Invalid search params: page',
      Symbol('s'),
      () => 'f',
      new Date(),
      new Error('plain'),
      new Error('outer', { cause: new Error('inner') }),
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:1'), { code: 'ECONNREFUSED' }),
      { query: 'silver anklet', params: { page: '2' } },
      { severity: 'high', code: 'LOW_STOCK' },
      [1, 'two', { three: 3 }],
    ];
    for (const value of values) expect(redactDatabaseError(value)).toBe(value);
  });

  test('removes the address from a rejected connection string', () => {
    let thrown: unknown;
    try {
      new URL(`postgres://user:${HASH}@[`);
    } catch (error) {
      thrown = error;
    }
    expect(shown(thrown)).toContain(HASH);
    const result = redactDatabaseError(thrown) as Error;

    expect(result.message).toBe('Invalid URL');
    expectNoSecrets(result);
  });

  test('never throws, and never passes on what it could not check', () => {
    const hostile = new Proxy(
      { secret: TOKEN },
      {
        ownKeys() {
          throw new Error('no');
        },
      },
    );
    expect(() => redactDatabaseError(hostile)).not.toThrow();
    expectNoSecrets(redactDatabaseError(hostile));

    const getter = {
      get boom(): never {
        throw new Error('no');
      },
    };
    expect(redactDatabaseError(getter)).toBe(getter);

    const badMessage = new Error('x');
    Object.defineProperty(badMessage, 'message', {
      get() {
        throw new Error('no');
      },
    });
    expect(() => redactDatabaseError(badMessage)).not.toThrow();

    let deep: Record<string, unknown> = { error: queryError() };
    for (let i = 0; i < 10_000; i += 1) deep = { deep };
    expect(() => redactDatabaseError(deep)).not.toThrow();
    expectNoSecrets(redactDatabaseError(deep));
  });
});

describe('databaseErrorCode', () => {
  test('finds the code through the causes', () => {
    expect(databaseErrorCode(queryError())).toBe('23505');
    expect(databaseErrorCode(new Error('outer', { cause: queryError() }))).toBe('23505');
  });

  test('gives nothing for anything that is not a short code', () => {
    for (const value of [undefined, 'x', new Error('x'), { code: `not a code ${TOKEN}` }, { code: 5 }]) {
      expect(databaseErrorCode(value)).toBeUndefined();
    }
    const loop = new Error('loop') as Error & { cause?: unknown };
    loop.cause = loop;
    expect(databaseErrorCode(loop)).toBeUndefined();
  });
});
