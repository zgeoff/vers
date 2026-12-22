import { expect, mock, test } from 'bun:test';
import { SpanStatusCode } from '@opentelemetry/api';
import type { ClientContext, StandardLazyResponse } from '@orpc/client';
import type { StandardLinkTransportInterceptorOptions } from '@orpc/client/standard';
import { createInMemoryTraces } from '@vers/test-utils/bun';
import { withTraceContext } from '../trace/with-trace-context';
import { makeTracingInterceptor } from './make-tracing-interceptor';

function setupTest() {
  return createInMemoryTraces();
}

test('it injects a traceparent built from the ambient trace context', async () => {
  const interceptor = makeTracingInterceptor();

  const next = mock((_options?: StandardLinkTransportInterceptorOptions<ClientContext>) =>
    Promise.resolve<StandardLazyResponse>({
      headers: {},
      resolveBody: () => Promise.resolve(undefined),
      status: 200,
    }),
  );

  const options = {
    context: {},
    next,
    path: ['session', 'refreshTokens'],
    request: {
      body: undefined,
      headers: {},
      method: 'POST',
      signal: undefined,
      url: '/rpc' as const,
    },
  };

  // with no tracer provider registered, the interceptor opens no client span whose own IDs would
  // replace the ambient ones in the header
  await withTraceContext(
    { spanID: '00f067aa0ba902b7', traceID: '4bf92f3577b34da6a3ce929d0e0e4736' },
    () => interceptor(options),
  );

  expect(next.mock.lastCall?.[0]?.request.headers['traceparent']).toBe(
    '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  );
});

test('it injects a traceparent built from a fresh trace when no ambient scope exists', async () => {
  const interceptor = makeTracingInterceptor();

  const next = mock((_options?: StandardLinkTransportInterceptorOptions<ClientContext>) =>
    Promise.resolve<StandardLazyResponse>({
      headers: {},
      resolveBody: () => Promise.resolve(undefined),
      status: 200,
    }),
  );

  const options = {
    context: {},
    next,
    path: ['session', 'refreshTokens'],
    request: {
      body: undefined,
      headers: {},
      method: 'POST',
      signal: undefined,
      url: '/rpc' as const,
    },
  };

  await interceptor(options);

  expect(next.mock.lastCall?.[0]?.request.headers['traceparent']).toMatch(
    /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/u,
  );
});

test('it names the client span by the procedure path and marks it failed on a 5xx response', async () => {
  const ctx = setupTest();
  const interceptor = makeTracingInterceptor();

  const options = {
    context: {},
    next: () =>
      Promise.resolve({ resolveBody: () => Promise.resolve(undefined), headers: {}, status: 500 }),
    path: ['session', 'refreshTokens'],
    request: {
      body: undefined,
      headers: {},
      method: 'POST',
      signal: undefined,
      url: '/rpc' as const,
    },
  };

  await interceptor(options);

  const [span] = ctx.exporter.getFinishedSpans();

  expect(span?.name).toBe('session.refreshTokens');
  expect(span?.status.code).toBe(SpanStatusCode.ERROR);
});

test('it marks the span failed and rethrows when the transport call throws', async () => {
  const ctx = setupTest();
  const interceptor = makeTracingInterceptor();

  const options = {
    context: {},
    next: () => Promise.reject(new Error('transport down')),
    path: ['session', 'refreshTokens'],
    request: {
      body: undefined,
      headers: {},
      method: 'POST',
      signal: undefined,
      url: '/rpc' as const,
    },
  };

  const pending = interceptor(options);

  await expect(pending).rejects.toThrowWithMessage(Error, 'transport down');

  const [span] = ctx.exporter.getFinishedSpans();

  expect(span?.status.code).toBe(SpanStatusCode.ERROR);
});
