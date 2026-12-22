import { expect, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { makeRequestLogger } from './make-request-logger';

test('it logs one structured line at info when a page request completes', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  const response = await requestLogger(new Request('https://example.test/nexus'), () =>
    Promise.resolve(new Response('ok')),
  );

  expect(response.status).toBe(200);
  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0]).toStrictEqual({
    fields: {
      durationMs: expect.toBeNumber(),
      method: 'GET',
      path: '/nexus',
      status: 200,
    },
    level: 'info',
    message: 'request completed',
  });
});

test('it excludes the query string from the logged path', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  await requestLogger(new Request('https://example.test/login?next=/account'), () =>
    Promise.resolve(new Response('ok')),
  );

  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0].fields).toContainEntry(['path', '/login']);
});

test('it logs a client error response at warn', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  await requestLogger(new Request('https://example.test/missing'), () =>
    Promise.resolve(new Response('nope', { status: 404 })),
  );

  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0].level).toBe('warn');
  expect(lines[0].fields).toContainEntry(['status', 404]);
});

test('it logs a server error response at error', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  await requestLogger(new Request('https://example.test/nexus'), () =>
    Promise.resolve(new Response('boom', { status: 500 })),
  );

  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0].level).toBe('error');
  expect(lines[0].fields).toContainEntry(['status', 500]);
});

test('it logs a served static asset at debug', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  await requestLogger(new Request('https://example.test/assets/app-3f2a.js'), () =>
    Promise.resolve(new Response('js', { status: 200 })),
  );

  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0].level).toBe('debug');
});

test('it logs a missing asset at warn rather than debug', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  await requestLogger(new Request('https://example.test/assets/gone.js'), () =>
    Promise.resolve(new Response('nope', { status: 404 })),
  );

  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0].level).toBe('warn');
});

test('it logs at error and rethrows when the handler throws', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  const thrown = new Error('handler exploded');

  const pending = requestLogger(new Request('https://example.test/nexus'), () =>
    Promise.reject(thrown),
  );

  await expect(pending).rejects.toBe(thrown);
  await expect(pending).toReject();

  expect(lines).toHaveLength(1);

  invariant(lines[0], 'one line was logged');

  expect(lines[0]).toStrictEqual({
    fields: {
      durationMs: expect.toBeNumber(),
      error: thrown,
      method: 'GET',
      path: '/nexus',
    },
    level: 'error',
    message: 'request failed',
  });
});

test('it logs at info and rethrows when the client dropped the request', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger({
    debug: (message, fields) => {
      lines.push({ fields, level: 'debug', message });
    },
    error: (message, fields) => {
      lines.push({ fields, level: 'error', message });
    },
    info: (message, fields) => {
      lines.push({ fields, level: 'info', message });
    },
    warn: (message, fields) => {
      lines.push({ fields, level: 'warn', message });
    },
  });

  const thrown = new Error('aborted');

  const pending = requestLogger(
    new Request('https://example.test/nexus', { signal: AbortSignal.abort(thrown) }),
    () => Promise.reject(thrown),
  );

  await expect(pending).rejects.toBe(thrown);
  await expect(pending).toReject();

  expect(lines).toStrictEqual([
    {
      fields: { durationMs: expect.toBeNumber(), method: 'GET', path: '/nexus' },
      level: 'info',
      message: 'request aborted',
    },
  ]);
});

test('it logs a request as overdue while it is still open past the overdue threshold', async () => {
  const lines: Array<{ fields: Record<string, unknown>; level: string; message: string }> = [];

  const requestLogger = makeRequestLogger(
    {
      debug: (message, fields) => {
        lines.push({ fields, level: 'debug', message });
      },
      error: (message, fields) => {
        lines.push({ fields, level: 'error', message });
      },
      info: (message, fields) => {
        lines.push({ fields, level: 'info', message });
      },
      warn: (message, fields) => {
        lines.push({ fields, level: 'warn', message });
      },
    },
    { overdueRequestMs: 10 },
  );

  const response = Promise.withResolvers<Response>();

  const completed = requestLogger(
    new Request('https://example.test/nexus'),
    () => response.promise,
  );

  await waitFor(() => {
    expect(lines.map((line) => line.message)).toStrictEqual(['request overdue']);
  });

  response.resolve(new Response('ok'));

  await completed;

  expect(lines.map((line) => line.message)).toStrictEqual(['request overdue', 'request completed']);
  expect(lines[0]?.fields).toStrictEqual({ elapsedMs: 10, method: 'GET', path: '/nexus' });
});
