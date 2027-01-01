import { expect, test } from 'bun:test';
import { trace } from '@opentelemetry/api';
import { createInMemoryTraces } from '@vers/test-utils/bun';
import { findActiveTrace } from './find-active-trace';
import { withTraceContext } from './with-trace-context';

test('it finds the span that is open', () => {
  createInMemoryTraces();

  const request = { traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) };

  const found = withTraceContext(request, () =>
    trace.getTracer('test').startActiveSpan('call', (span) => {
      const active = findActiveTrace();

      span.end();

      return { active, span: span.spanContext() };
    }),
  );

  expect(found.active).toStrictEqual({ traceID: found.span.traceId, spanID: found.span.spanId });
});

test("it finds the request's trace when no span is open", () => {
  const request = { traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) };

  expect(withTraceContext(request, findActiveTrace)).toStrictEqual(request);
});

test('it finds nothing outside a request', () => {
  expect(findActiveTrace()).toBeUndefined();
});
