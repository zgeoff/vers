import { expect, onTestFinished, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';
import { setSentryHandleForTesting } from '@vers/telemetry-otel';
import { reportUnexpectedError, startNodeErrorReporting } from '@vers/telemetry-otel/node';
import { updateEnv, waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { logger } from './server/logger';
import { makeRequestLogger } from './server/make-request-logger';
import { makeRequestTrace } from './server/make-request-trace';
import { withMiddleware } from './server/middleware';
import { startServerTelemetry } from './start-server-telemetry';

function setupTest() {
  const recorded: Array<Readonly<ErrorEvent>> = [];

  const bodies = new Map<string, string>();

  const handleExport = async (request: Request): Promise<Response> => {
    const bytes = await request.arrayBuffer();

    // protobuf writes each string field as its raw UTF-8 bytes, so a decoded body shows them
    bodies.set(new URL(request.url).pathname, new TextDecoder().decode(bytes));

    return Response.json({});
  };

  const collector = Bun.serve({ fetch: handleExport, port: 0 });
  const previousHandle = setSentryHandleForTesting(undefined);

  updateEnv('OTEL_EXPORTER_OTLP_ENDPOINT', `http://127.0.0.1:${collector.port}`);

  const telemetry = startServerTelemetry({
    isProduction: false,
    LOGGING: 'info',
    NODE_ENV: 'test',
    SENTRY_DSN: undefined,
  });

  onTestFinished(async () => {
    setSentryHandleForTesting(previousHandle);

    metrics.disable();

    await telemetry.stop();
    await Sentry.close();
    await collector.stop(true);
  });

  startNodeErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    environment: 'test',
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  return { bodies, recorded, telemetry };
}

test("it keeps one request's tag and user off a concurrent request's error event", async () => {
  const ctx = setupTest();
  const releaseGate = Promise.withResolvers<void>();

  const handleRequest = withMiddleware(
    [makeRequestTrace(ctx.telemetry.traceScope)],
    async (request) => {
      if (new URL(request.url).pathname === '/hold') {
        Sentry.setTag('flow', 'hold');
        Sentry.setUser({ id: 'user-holding' });

        await releaseGate.promise;

        return new Response('held');
      }

      reportUnexpectedError(new Error('Service Unavailable'));

      releaseGate.resolve();

      return new Response('failed');
    },
  );

  // on Node the SDK's http server integration forks an isolation scope around each request; Bun's
  // node:http publishes no request-start channel for it, so each request forks one the same way
  const held = Sentry.withIsolationScope(() =>
    handleRequest(new Request('http://localhost/hold', { headers: { accept: 'text/html' } })),
  );

  await Sentry.withIsolationScope(() =>
    handleRequest(new Request('http://localhost/fail', { headers: { accept: 'text/html' } })),
  );

  await held;

  await waitFor(() => {
    expect(ctx.recorded).toHaveLength(1);
  });

  invariant(ctx.recorded[0], 'the concurrent fault was recorded');

  expect(ctx.recorded[0].tags?.['flow']).toBeUndefined();
  expect(ctx.recorded[0].user).toBeUndefined();
});

test('it sends the log lines and the span of a request to the collector, and puts its trace on the error event', async () => {
  const ctx = setupTest();

  const handleRequest = withMiddleware(
    [makeRequestTrace(ctx.telemetry.traceScope), makeRequestLogger(logger)],
    () => {
      reportUnexpectedError(new Error('Bad Gateway'));

      return new Response('failed');
    },
  );

  const response = await handleRequest(
    new Request('http://localhost/account', {
      headers: {
        accept: 'text/html',
        traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      },
    }),
  );

  await ctx.telemetry.stop();

  await waitFor(() => {
    expect(ctx.recorded).toHaveLength(1);
  });

  expect(ctx.bodies.get('/v1/logs')).toIncludeMultiple([
    'request completed',
    '4bf92f3577b34da6a3ce929d0e0e4736',
  ]);

  expect(ctx.bodies.get('/v1/traces')).toInclude('/account');
  expect(response.headers.get('x-trace-id')).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
  expect(ctx.recorded[0]?.tags?.['traceID']).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
  expect(ctx.recorded[0]?.contexts?.trace?.trace_id).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
});
