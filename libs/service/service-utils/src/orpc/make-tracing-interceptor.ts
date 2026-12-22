import { SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import type { ClientContext } from '@orpc/client';
import type { StandardLinkTransportInterceptor } from '@orpc/client/standard';
import { buildTraceparent, createTraceContext } from '@vers/trace';
import { findSpanTraceContext } from '../trace/find-span-trace-context';
import { findTraceContext } from '../trace/find-trace-context';

export function makeTracingInterceptor<
  T extends ClientContext = ClientContext,
>(): StandardLinkTransportInterceptor<T> {
  return (options) => {
    const tracer = trace.getTracer('@vers/service-utils');

    return tracer.startActiveSpan(
      options.path.join('.'),
      { kind: SpanKind.CLIENT },
      async (span) => {
        const outboundTrace = findSpanTraceContext() ?? findTraceContext() ?? createTraceContext();

        try {
          const response = await options.next({
            ...options,
            request: {
              ...options.request,
              headers: {
                ...options.request.headers,
                traceparent: buildTraceparent(outboundTrace),
              },
            },
          });

          if (response.status >= 500) {
            span.setStatus({ code: SpanStatusCode.ERROR });
          }

          return response;
        } catch (error) {
          const exception = error instanceof Error ? error : String(error);

          span.recordException(exception);
          span.setStatus({ code: SpanStatusCode.ERROR });
          throw error;
        } finally {
          span.end();
        }
      },
    );
  };
}
