import { expect, test } from 'bun:test';
import { SpanStatusCode } from '@opentelemetry/api';
import {
  findSpanTraceContext,
  findTraceContext,
  withTraceContext,
} from '@vers/telemetry-otel/trace';
import { createInMemoryTraces } from '@vers/test-utils/bun';
import { makeRequestTrace } from './make-request-trace';

function setupTest() {
  const withRequestTrace = makeRequestTrace({
    findSpanTrace: findSpanTraceContext,
    withTrace: withTraceContext,
  });

  return { withRequestTrace };
}

test('it continues the trace named by a valid inbound traceparent', async () => {
  const ctx = setupTest();

  const request = new Request('https://example.test/nexus', {
    headers: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' },
  });

  const response = await ctx.withRequestTrace(request, () => Promise.resolve(new Response('ok')));

  expect(response.headers.get('x-trace-id')).toBe('0af7651916cd43dd8448eb211c80319c');
});

test('it starts a fresh trace when no traceparent came in', async () => {
  const ctx = setupTest();

  const response = await ctx.withRequestTrace(new Request('https://example.test/nexus'), () =>
    Promise.resolve(new Response('ok')),
  );

  expect(response.headers.get('x-trace-id')).toMatch(/^[0-9a-f]{32}$/u);
});

test('it starts a fresh trace when the inbound traceparent is malformed', async () => {
  const ctx = setupTest();

  const request = new Request('https://example.test/nexus', {
    headers: { traceparent: '00-not-a-real-header' },
  });

  const response = await ctx.withRequestTrace(request, () => Promise.resolve(new Response('ok')));

  expect(response.headers.get('x-trace-id')).toMatch(/^[0-9a-f]{32}$/u);
});

test('it exposes the trace scope to work running inside the request', async () => {
  const ctx = setupTest();

  const request = new Request('https://example.test/nexus', {
    headers: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' },
  });

  let observed = findTraceContext();

  await ctx.withRequestTrace(request, () => {
    observed = findTraceContext();

    return Promise.resolve(new Response('ok'));
  });

  expect(observed?.traceID).toBe('0af7651916cd43dd8448eb211c80319c');
  expect(findTraceContext()).toBeUndefined();
});

test('it relays a redirect response even when its headers refuse the stamp', async () => {
  const ctx = setupTest();

  // Node marks redirect headers immutable while Bun leaves them writable; a set-refusing Headers
  // stand-in pins the immutable behaviour so the test exercises the same path in both runtimes
  const redirect = Response.redirect('https://example.test/nexus', 301);

  const sealedHeaders = new Headers(redirect.headers);

  Object.defineProperty(sealedHeaders, 'set', {
    value: (): never => {
      throw new TypeError('immutable');
    },
  });

  Object.defineProperty(redirect, 'headers', { value: sealedHeaders });

  const response = await ctx.withRequestTrace(new Request('https://example.test/nexus/'), () =>
    Promise.resolve(redirect),
  );

  expect(response.status).toBe(301);
  expect(response.headers.get('location')).toBe('https://example.test/nexus');
  expect(response).toBe(redirect);
  expect(response.headers.get('x-trace-id')).toBeNull();
});

test('it opens a SERVER span for a request once a tracer provider is registered, reporting x-trace-id as the span trace id', async () => {
  const ctx = setupTest();
  const traces = createInMemoryTraces();

  const request = new Request('https://example.test/nexus', {
    headers: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' },
  });

  const response = await ctx.withRequestTrace(request, () => Promise.resolve(new Response('ok')));

  const [span] = traces.exporter.getFinishedSpans();

  expect(span?.name).toBe('HTTP GET');
  expect(span?.attributes['url.path']).toBe('/nexus');
  expect(span?.spanContext().traceId).toBe('0af7651916cd43dd8448eb211c80319c');
  expect(response.headers.get('x-trace-id')).toBe('0af7651916cd43dd8448eb211c80319c');
});

test('it marks the span failed for a 5xx response', async () => {
  const ctx = setupTest();
  const traces = createInMemoryTraces();

  await ctx.withRequestTrace(new Request('https://example.test/nexus'), () =>
    Promise.resolve(new Response('boom', { status: 500 })),
  );

  const [span] = traces.exporter.getFinishedSpans();

  expect(span?.status.code).toBe(SpanStatusCode.ERROR);
});

test('it marks the span failed and rethrows when the handler throws', async () => {
  const ctx = setupTest();
  const traces = createInMemoryTraces();

  const pending = ctx.withRequestTrace(new Request('https://example.test/nexus'), () => {
    throw new Error('handler exploded');
  });

  await expect(pending).rejects.toThrowWithMessage(Error, 'handler exploded');

  const [span] = traces.exporter.getFinishedSpans();

  expect(span?.status.code).toBe(SpanStatusCode.ERROR);
});

test('it skips opening a span for a served static asset', async () => {
  const ctx = setupTest();
  const traces = createInMemoryTraces();

  await ctx.withRequestTrace(new Request('https://example.test/app.js'), () =>
    Promise.resolve(new Response('ok')),
  );

  expect(traces.exporter.getFinishedSpans()).toHaveLength(0);
});

test('it skips opening a span for the /health probe', async () => {
  const ctx = setupTest();
  const traces = createInMemoryTraces();

  await ctx.withRequestTrace(new Request('https://example.test/health'), () =>
    Promise.resolve(new Response('ok')),
  );

  expect(traces.exporter.getFinishedSpans()).toHaveLength(0);
});
