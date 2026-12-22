import { expect, mock, onTestFinished, test } from 'bun:test';
import { setImmediate } from 'node:timers/promises';
import { trace } from '@opentelemetry/api';
import { openapi } from '@orpc/openapi';
import { implement } from '@orpc/server';
import { authedRoute, defineErrors, publicRoute } from '@vers/contract-base';
import { createServiceToken, resolveTestServiceKeyPair } from '@vers/service-test-utils/bun';
import { findSpanTraceContext } from '@vers/service-utils';
import { buildRPCTestClient, collectConformanceCases } from '@vers/test-utils';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { updateEnv, waitFor } from '@zgeoff/testing';
import { expectTypeOf } from 'expect-type';
import invariant from 'tiny-invariant';
import * as z from 'zod';
import { createService } from './create-service';
import { sentryHandle } from './sentry-handle';
import { setSentryHandleForTesting } from './set-sentry-handle-for-testing';
import type { ServiceContext } from './types';

function setupTest() {
  const contract = {
    getActiveSpanStability: publicRoute.output(z.object({ sameSpanAcrossAwaits: z.boolean() })),
    getSpanTraceID: publicRoute.output(z.object({ traceID: z.string().nullable() })),
    getThing: authedRoute
      .meta(openapi({ method: 'GET', path: '/things' }))
      .input(z.object({ id: z.string() }))
      .output(z.object({ id: z.string() })),
    hold: publicRoute
      .input(z.object({ label: z.string() }))
      .output(z.object({ released: z.boolean() })),
    ping: publicRoute.output(z.object({ pong: z.boolean() })),
    refuse: publicRoute
      .output(z.object({}))
      .errors(defineErrors({ SESSION_EVICTED: { data: z.object({}), message: 'Evicted' } })),
    throwPlainError: publicRoute.output(z.object({})),
  };

  const os = implement(contract).$context<ServiceContext>();
  const holdGate = Promise.withResolvers<void>();

  const router = {
    getActiveSpanStability: os.getActiveSpanStability.handler(async () => {
      // a macrotask yield and a Promise.all each cross a real await boundary, where a runtime
      // that loses async context drops the request's active span
      const before = trace.getActiveSpan();

      await setImmediate();

      await Promise.all([Promise.resolve(), Promise.resolve()]);

      const after = trace.getActiveSpan();

      return { sameSpanAcrossAwaits: before !== undefined && before === after };
    }),
    getSpanTraceID: os.getSpanTraceID.handler(() => ({
      traceID: findSpanTraceContext()?.traceID ?? null,
    })),
    getThing: os.getThing.handler((opts) => {
      if (opts.context.actingUserID === null) {
        throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
      }

      return { id: opts.input.id };
    }),
    hold: os.hold.handler(async () => {
      await holdGate.promise;

      return { released: true };
    }),
    ping: os.ping.handler(() => ({ pong: true })),
    refuse: os.refuse.handler((opts) => {
      throw opts.errors.SESSION_EVICTED({ data: {} });
    }),
    throwPlainError: os.throwPlainError.handler(() => {
      throw new Error('a secret internal detail');
    }),
  };

  return { contract, releaseHold: holdGate.resolve, router };
}

test('it throws at boot when SERVICE_AUTH_JWKS is missing', async () => {
  updateEnv('SERVICE_AUTH_JWKS', undefined);

  const ctx = setupTest();

  await expect(
    createService({
      resources: () => ({}),
      allowedIssuers: ['app-web'],
      createRouter: () => ctx.router,
      envShape: {},
      name: 'test-service',
    }),
  ).rejects.toThrowWithMessage(Error, /SERVICE_AUTH_JWKS/u);
});

test('it applies default PORT and LOG_LEVEL when unset', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('LOG_LEVEL', undefined);
  updateEnv('PORT', undefined);
  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  expect(service.env.PORT).toBe(3000);
  expect(service.env.LOG_LEVEL).toBe('info');
});

test('it parses a service-specific envShape variable onto env', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('CUSTOM_GREETING', 'hi there');
  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: { CUSTOM_GREETING: z.string() },
    name: 'test-service',
  });

  expectTypeOf(service.env.PORT).toEqualTypeOf<number>();
  expectTypeOf(service.env.CUSTOM_GREETING).toEqualTypeOf<string>();

  expect(service.env.CUSTOM_GREETING).toBe('hi there');
});

test('it resolves when OTEL_EXPORTER_OTLP_ENDPOINT is set, wiring the OTel plugin and log shipping at boot', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('OTEL_EXPORTER_OTLP_ENDPOINT', 'http://127.0.0.1:1/');
  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  await expect(
    createService({
      resources: () => ({}),
      allowedIssuers: ['app-web'],
      createRouter: () => ctx.router,
      envShape: {},
      name: 'test-service',
    }),
  ).toResolve();
});

test('it ships a service log entry to the OTLP logs endpoint with its level, category and fields', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  const logExports: Array<string> = [];

  const handleExport = async (request: Request): Promise<Response> => {
    if (new URL(request.url).pathname === '/v1/logs') {
      const bytes = await request.arrayBuffer();

      // protobuf writes each string field as its raw UTF-8 bytes, so a decoded body shows them
      logExports.push(new TextDecoder().decode(bytes));
    }

    return Response.json({});
  };

  const collector = Bun.serve({ fetch: handleExport, port: 0 });

  onTestFinished(async () => {
    await collector.stop();
  });

  updateEnv('OTEL_EXPORTER_OTLP_ENDPOINT', `http://127.0.0.1:${collector.port}`);
  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
  });

  service.logger.warn('ledger drift detected', { driftSource: 'nightly-recount' });

  await service.stop();

  expect(logExports).toHaveLength(1);

  expect(logExports[0]).toIncludeMultiple([
    'ledger drift detected',
    'warning',
    'category',
    'test-ledger',
    'driftSource',
    'nightly-recount',
  ]);
});

test('it keeps the active OTel span bound to the request across awaits under the Elysia plugin', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('OTEL_EXPORTER_OTLP_ENDPOINT', 'http://127.0.0.1:1/');
  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    token,
  });

  const result = await client.getActiveSpanStability();

  expect(result.sameSpanAcrossAwaits).toBeTrue();
});

test('it serves a router built by an async createRouter', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => Promise.resolve(ctx.router),
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    actingUserID: 'user-1',
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.getThing({ id: 'thing-1' })).resolves.toStrictEqual({
    id: 'thing-1',
  });
});

test('it rejects an /rpc call with no Authorization header with a plain 401', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/ping', {
      headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(401);
  expect(response.headers.get('x-trace-id')).toBe('4bf92f3577b34da6a3ce929d0e0e4736');

  await expect(response.json()).resolves.toStrictEqual({
    error: 'invalid-service-token',
  });
});

test('it rejects an /rpc call with a garbage token with a plain 401', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/ping', {
      headers: { authorization: 'Bearer not-a-real-token' },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(401);

  await expect(response.json()).resolves.toStrictEqual({
    error: 'invalid-service-token',
  });
});

test('it rejects an /rpc call with an expired token with a plain 401', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    expiresIn: '-1s',
    privateKey: keyPair.privateKey,
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/ping', {
      headers: { authorization: `Bearer ${token}` },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(401);

  await expect(response.json()).resolves.toStrictEqual({
    error: 'invalid-service-token',
  });
});

test('it rejects an /rpc call with a wrong-audience token with a plain 401', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'some-other-service',
    privateKey: keyPair.privateKey,
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/ping', {
      headers: { authorization: `Bearer ${token}` },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(401);

  await expect(response.json()).resolves.toStrictEqual({
    error: 'invalid-service-token',
  });
});

test('it returns data from an authed procedure given a valid token naming an acting user', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    actingUserID: 'user-1',
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.getThing({ id: 'thing-1' })).resolves.toStrictEqual({
    id: 'thing-1',
  });
});

test('it throws a contract-shaped UNAUTHORIZED for an authed procedure given a valid anonymous token', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.getThing({ id: 'thing-1' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});

test('it serves /health without any token', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const response = await service.app.handle(new Request('http://test.local/health'));

  expect(response.status).toBe(200);

  await expect(response.json()).resolves.toStrictEqual({
    service: 'test-service',
    status: 'ok',
  });
});

test('it mints a fresh trace id when no traceparent is supplied', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const response = await service.app.handle(new Request('http://test.local/health'));

  expect(response.headers.get('x-trace-id')).toMatch(/^[0-9a-f]{32}$/u);
});

test('it continues the trace named by an inbound traceparent header', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const response = await service.app.handle(
    new Request('http://test.local/health', {
      headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
    }),
  );

  expect(response.headers.get('x-trace-id')).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
});

test('it reports the OTel span trace id as x-trace-id when no traceparent came in', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('OTEL_EXPORTER_OTLP_ENDPOINT', 'http://127.0.0.1:1/');
  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const responses: Array<Response> = [];

  const handleRequest = async (request: Request): Promise<Response> => {
    const response = await service.app.handle(request);

    responses.push(response);

    return response;
  };

  const client = buildRPCTestClient<typeof ctx.contract>({ handle: handleRequest }, { token });

  const result = await client.getSpanTraceID();

  const [response] = responses;

  invariant(result.traceID !== null, 'expected an active span inside the handler');
  invariant(response !== undefined, 'expected the RPC response to be captured');

  expect(result.traceID).toMatch(/^[0-9a-f]{32}$/u);
  expect(response.headers.get('x-trace-id')).toBe(result.traceID);
});

test('it mints a fresh trace id for a malformed traceparent header', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const response = await service.app.handle(
    new Request('http://test.local/health', {
      headers: { traceparent: 'garbage' },
    }),
  );

  expect(response.headers.get('x-trace-id')).toMatch(/^[0-9a-f]{32}$/u);
});

test('it masks an unexpected handler error as a bare INTERNAL_SERVER_ERROR', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.throwPlainError()).rejects.toMatchObject({
    cause: { response: { status: 500 } },
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Internal Server Error',
  });
});

test('it reports an unexpected handler error to the error backend exactly once', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);
  updateEnv('SENTRY_DSN', undefined);

  const ctx = setupTest();
  const previousHandle = sentryHandle.current;
  const reported: Array<unknown> = [];

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  // no SENTRY_DSN is set, so the service's own error-reporting start no-ops and never
  // overwrites this stub
  setSentryHandleForTesting({
    captureException: (error) => {
      reported.push(error);
    },
    flush: () => Promise.resolve(true),
  });

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.throwPlainError()).rejects.toMatchObject({
    code: 'INTERNAL_SERVER_ERROR',
  });

  await waitFor(() => {
    expect(reported).toHaveLength(1);
  });
});

test('it does not serve the dropped /api and /spec.json paths', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const apiResponse = await service.app.handle(
    new Request('http://test.local/api/things?id=thing-1'),
  );

  const specResponse = await service.app.handle(new Request('http://test.local/spec.json'));

  expect(apiResponse.status).toBe(404);
  expect(specResponse.status).toBe(404);
});

test('it passes every conformance case collected from its own contract', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const anonymousToken = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const cases = collectConformanceCases(ctx.contract, {
    anonymousHeaders: { authorization: `Bearer ${anonymousToken}` },
    authedSamples: { getThing: { id: 'thing-1' } },
  });

  for (const conformanceCase of cases) {
    await expect(conformanceCase.run(service.app)).toResolve();
  }
});

test('it logs one structured request line when an /rpc call completes', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'info' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await client.ping();

  expect(logs.records).toMatchObject([
    {
      category: ['test-service'],
      level: 'info',
      properties: {
        durationMs: expect.toBeNumber(),
        method: 'POST',
        path: '/rpc/ping',
        status: 200,
      },
      rawMessage: 'request completed',
    },
  ]);
});

test('it logs the rejection reason when the trust boundary rejects a request', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  await service.app.handle(
    new Request('http://test.local/rpc/ping', {
      headers: { authorization: 'Bearer not-a-real-token' },
      method: 'POST',
    }),
  );

  expect(logs.records).toMatchObject([
    {
      level: 'warning',
      properties: {
        durationMs: expect.toBeNumber(),
        failure: 'invalid-service-token',
        method: 'POST',
        path: '/rpc/ping',
        status: 401,
      },
      rawMessage: 'service token rejected',
    },
  ]);
});

test('it logs a refused /rpc call at warn with the code, the status, and the data the contract declares', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const anonymousToken = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${anonymousToken}` },
  });

  const pending = client.getThing({ id: 'thing-1' });

  await expect(pending).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

  expect(logs.records).toPartiallyContain({
    level: 'warning',
    properties: { code: 'UNAUTHORIZED', data: { reason: 'missing-session' }, status: 401 },
    rawMessage: 'request refused',
  });
});

test('it answers and logs a bespoke declared error with the status its code maps to', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/refuse', {
      headers: { authorization: `Bearer ${token}` },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(403);

  expect(logs.records).toPartiallyContain({
    level: 'warning',
    properties: { code: 'SESSION_EVICTED', data: {}, status: 403 },
    rawMessage: 'request refused',
  });
});

test('it logs an undeclared 4xx at warn with its code and status and no data', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/hold', {
      body: JSON.stringify({ json: { label: 42 } }),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(400);

  expect(logs.records).toPartiallyContain({
    level: 'warning',
    properties: { code: 'BAD_REQUEST', status: 400 },
    rawMessage: 'request refused',
  });
});

test('it logs a failed /rpc call at error severity', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'error' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  const pending = client.throwPlainError();

  await expect(pending).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

  expect(logs.records).toPartiallyContain({
    level: 'error',
    properties: {
      durationMs: expect.toBeNumber(),
      method: 'POST',
      path: '/rpc/throwPlainError',
      status: 500,
    },
    rawMessage: 'request completed',
  });
});

test('it serves /health without logging a request line', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const logs = createInMemoryLogs({ lowestLevel: 'trace' });

  await service.app.handle(new Request('http://test.local/health'));

  expect(logs.records).toBeEmpty();
});

test('it logs a request past its slow-request threshold at warn with slow and thresholdMs', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
    slowRequestMs: 0,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await client.ping();

  expect(logs.records).toMatchObject([
    {
      level: 'warning',
      properties: {
        durationMs: expect.toBeNumber(),
        method: 'POST',
        path: '/rpc/ping',
        slow: true,
        status: 200,
        thresholdMs: 0,
      },
      rawMessage: 'request completed',
    },
  ]);
});

test('it logs a request as overdue while it is still open past the overdue threshold', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
    overdueRequestMs: 10,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  const held = client.hold({ label: 'overdue' });

  await waitFor(() => {
    expect(logs.records).toMatchObject([
      {
        level: 'warning',
        properties: { elapsedMs: 10, method: 'POST', path: '/rpc/hold' },
        rawMessage: 'request overdue',
      },
    ]);
  });

  ctx.releaseHold();

  await held;
});

test('it writes no overdue line for a request that finishes inside the threshold', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
    overdueRequestMs: 1000,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await client.ping();

  expect(logs.records).toBeEmpty();
});

test('it keeps a slow 5xx at error severity without the slow flag', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
    slowRequestMs: 0,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'error' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.throwPlainError()).toReject();

  expect(logs.records).toPartiallyContain({
    level: 'error',
    properties: {
      durationMs: expect.toBeNumber(),
      method: 'POST',
      path: '/rpc/throwPlainError',
      status: 500,
    },
    rawMessage: 'request completed',
  });
});

test('it keeps a request under its slow-request threshold at its status-derived level with no slow flag', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
    slowRequestMs: 1000,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'info' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await client.ping();

  expect(logs.records).toMatchObject([
    {
      level: 'info',
      properties: {
        durationMs: expect.toBeNumber(),
        method: 'POST',
        path: '/rpc/ping',
        status: 200,
      },
      rawMessage: 'request completed',
    },
  ]);
});

test('it honors a per-path slow-request override over the default threshold', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
    slowRequestMs: 10_000,
    slowRequestOverridesMs: { '/rpc/ping': 0 },
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const token = await createServiceToken({
    audience: 'test-service',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await client.ping();

  expect(logs.records).toMatchObject([
    {
      level: 'warning',
      properties: {
        durationMs: expect.toBeNumber(),
        method: 'POST',
        path: '/rpc/ping',
        slow: true,
        status: 200,
        thresholdMs: 0,
      },
      rawMessage: 'request completed',
    },
  ]);
});

test('it serves a call from a permitted issuer', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web', 'service-activity'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    issuer: 'service-activity',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(client.ping()).resolves.toStrictEqual({ pong: true });
});

test('it rejects a call from an issuer the service does not accept with 403', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();
  let handlerRan = false;
  const os = implement(ctx.contract).$context<ServiceContext>();

  const router = {
    ...ctx.router,
    ping: os.ping.handler(() => {
      handlerRan = true;

      return { pong: true };
    }),
  };

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web', 'service-activity'],
    createRouter: () => router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    issuer: 'service-replay',
    privateKey: keyPair.privateKey,
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/ping', {
      headers: { authorization: `Bearer ${token}` },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(403);

  await expect(response.json()).resolves.toStrictEqual({ error: 'issuer-not-permitted' });

  expect(handlerRan).toBeFalse();
});

test('it gives the handler the verified issuer', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();
  let capturedIssuer: string | undefined;
  const os = implement(ctx.contract).$context<ServiceContext>();

  const router = {
    ...ctx.router,
    ping: os.ping.handler((opts) => {
      capturedIssuer = opts.context.issuer;

      return { pong: true };
    }),
  };

  const service = await createService({
    resources: () => ({}),
    allowedIssuers: ['app-web', 'service-activity'],
    createRouter: () => router,
    envShape: {},
    name: 'test-service',
  });

  const token = await createServiceToken({
    audience: 'test-service',
    issuer: 'service-activity',
    privateKey: keyPair.privateKey,
  });

  const client = buildRPCTestClient<typeof ctx.contract>(service.app, {
    headers: { authorization: `Bearer ${token}` },
  });

  await client.ping();

  expect(capturedIssuer).toBe('service-activity');
});

test('it hands the acquired resources to the router and exposes them on the service', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();
  const pool = { name: 'ledger-pool' };
  const createRouter = mock((..._args: Array<unknown>) => ctx.router);

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter,
    envShape: {},
    name: 'test-ledger',
    resources: (_runtime, scope) => ({ pool: scope.adopt(pool, () => {}) }),
  });

  expect(createRouter).toHaveBeenCalledExactlyOnceWith(expect.anything(), { pool });
  expect(service.resources).toStrictEqual({ pool });
});

test('it disposes its resources in reverse order of acquisition when it stops', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();
  const stopped: Array<string> = [];

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
    resources: (_runtime, scope) => ({
      pool: scope.adopt('pool', (name) => {
        stopped.push(name);
      }),
      queue: scope.adopt('queue', (name) => {
        stopped.push(name);
      }),
    }),
  });

  await service.stop();

  expect(stopped).toStrictEqual(['queue', 'pool']);
});

test('it disposes the resources it acquired when the router fails to build', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const stopped: Array<string> = [];

  const booting = createService({
    allowedIssuers: ['app-web'],
    createRouter: () => {
      throw new Error('ledger schema is missing');
    },
    envShape: {},
    name: 'test-ledger',
    resources: (_runtime, scope) => ({
      pool: scope.adopt('pool', (name) => {
        stopped.push(name);
      }),
    }),
  });

  await expect(booting).rejects.toStrictEqual(new Error('ledger schema is missing'));

  expect(stopped).toStrictEqual(['pool']);
});

test('it keeps the boot failure beside the disposal failure when both fail', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const booting = createService({
    allowedIssuers: ['app-web'],
    createRouter: () => {
      throw new Error('ledger schema is missing');
    },
    envShape: {},
    name: 'test-ledger',
    resources: (_runtime, scope) => ({
      pool: scope.adopt('pool', () => Promise.reject(new Error('pool close timed out'))),
    }),
  });

  await expect(booting).rejects.toBeInstanceOf(AggregateError);

  await expect(booting).rejects.toMatchObject({
    errors: [
      new Error('ledger schema is missing'),
      { errors: [new Error('pool close timed out')] },
    ],
  });
});

test.each(['SIGINT', 'SIGTERM'] as const)(
  'it stops serving, disposes its resources and exits 0 on %s',
  async (signal) => {
    const keyPair = await resolveTestServiceKeyPair();

    updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

    const ctx = setupTest();
    const stopped: Array<string> = [];
    const exit = mock((_code: number) => {});

    const service = await createService({
      allowedIssuers: ['app-web'],
      createRouter: () => ctx.router,
      envShape: {},
      name: 'test-ledger',
      resources: (_runtime, scope) => ({
        pool: scope.adopt('pool', (name) => {
          stopped.push(name);
        }),
      }),
    });

    onTestFinished(() => service.stop());

    service.serve({ exit, port: 0 });

    const port = service.app.server?.port;

    invariant(port !== undefined, 'a served service listens on a port');

    process.emit(signal);

    await waitFor(() => {
      expect(exit).toHaveBeenCalledExactlyOnceWith(0);
    });

    expect(stopped).toStrictEqual(['pool']);

    await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
  },
);

test('it reports a resource that fails to stop on SIGTERM and exits 1', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);
  updateEnv('SENTRY_DSN', undefined);

  const ctx = setupTest();
  const previousHandle = sentryHandle.current;
  const reported: Array<unknown> = [];
  const exit = mock((_code: number) => {});

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  setSentryHandleForTesting({
    captureException: (error) => {
      reported.push(error);
    },
    flush: () => Promise.resolve(true),
  });

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
    resources: (_runtime, scope) => ({
      queue: scope.adopt('queue', () => Promise.reject(new Error('queue stop timed out'))),
    }),
  });

  service.serve({ exit, port: 0 });
  process.emit('SIGTERM');

  await waitFor(() => {
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  expect(reported).toHaveLength(1);
});

test('it exits 1 on SIGTERM when the final error report flush fails', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);
  updateEnv('SENTRY_DSN', undefined);

  const ctx = setupTest();
  const previousHandle = sentryHandle.current;
  const exit = mock((_code: number) => {});

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  setSentryHandleForTesting({
    captureException: () => {},
    flush: () => Promise.reject(new Error('flush transport is gone')),
  });

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
    resources: () => ({}),
  });

  service.serve({ exit, port: 0 });
  process.emit('SIGTERM');

  await waitFor(() => {
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});

test('it runs the boot work against its resources once it serves', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();
  const onBoot = mock((..._args: Array<unknown>) => Promise.resolve());

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
    onBoot,
    resources: () => ({ queue: 'ledger-queue' }),
  });

  onTestFinished(() => service.stop());

  service.serve({ exit: () => {}, port: 0 });

  await waitFor(() => {
    expect(onBoot).toHaveBeenCalledExactlyOnceWith({ queue: 'ledger-queue' });
  });
});

test('it finishes the boot work before it disposes the resources the work reads', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);

  const ctx = setupTest();
  const events: Array<string> = [];
  const bootGate = Promise.withResolvers<void>();

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
    onBoot: async () => {
      await bootGate.promise;

      events.push('boot work finished');
    },
    resources: (_runtime, scope) => ({
      pool: scope.adopt('pool', () => {
        events.push('pool disposed');
      }),
    }),
  });

  service.serve({ exit: () => {}, port: 0 });

  const stopped = service.stop();

  bootGate.resolve();

  await stopped;

  expect(events).toStrictEqual(['boot work finished', 'pool disposed']);
});

test('it reports failed boot work and keeps serving', async () => {
  const keyPair = await resolveTestServiceKeyPair();

  updateEnv('SERVICE_AUTH_JWKS', keyPair.jwksJSON);
  updateEnv('SENTRY_DSN', undefined);

  const ctx = setupTest();
  const previousHandle = sentryHandle.current;
  const reported: Array<unknown> = [];

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  setSentryHandleForTesting({
    captureException: (error) => {
      reported.push(error);
    },
    flush: () => Promise.resolve(true),
  });

  const service = await createService({
    allowedIssuers: ['app-web'],
    createRouter: () => ctx.router,
    envShape: {},
    name: 'test-ledger',
    onBoot: () => Promise.reject(new Error('boot drain failed')),
    resources: () => ({}),
  });

  onTestFinished(() => service.stop());

  service.serve({ exit: () => {}, port: 0 });

  await waitFor(() => {
    expect(reported).toStrictEqual([new Error('boot drain failed')]);
  });

  const health = await fetch(`http://127.0.0.1:${service.app.server?.port}/health`);

  expect(health.status).toBe(200);
});
