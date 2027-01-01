import { SpanKind, SpanStatusCode, context, propagation, trace } from '@opentelemetry/api';
import { createTraceContext, parseTraceparent } from '@vers/trace';
import type { TraceContext } from '@vers/trace';
import type { Middleware } from './middleware';

export interface TraceScope {
  // the trace of the span that is open
  readonly findSpanTrace: () => TraceContext | undefined;
  readonly withTrace: <T>(trace: TraceContext, scope: () => T) => T;
}

const ASSET_PATH_PATTERN = /\.[a-z0-9]+$/iu;

export function makeRequestTrace(scope: TraceScope): Middleware {
  return (request, next) => {
    const pathname = new URL(request.url).pathname;

    if (pathname === '/health' || ASSET_PATH_PATTERN.test(pathname)) {
      return runWithoutSpan(scope, request, next);
    }

    return runWithServerSpan(scope, request, pathname, next);
  };
}

function runWithoutSpan(
  scope: TraceScope,
  request: Request,
  next: () => Promise<Response>,
): Promise<Response> {
  const traceContext = resolveTraceContext(scope, request);

  return scope.withTrace(traceContext, () => withTraceIDHeader(traceContext.traceID, next));
}

function resolveTraceContext(scope: TraceScope, request: Request) {
  return (
    scope.findSpanTrace() ??
    createTraceContext(parseTraceparent(request.headers.get('traceparent')) ?? undefined)
  );
}

async function withTraceIDHeader(
  traceID: string,
  next: () => Promise<Response>,
): Promise<Response> {
  const response = await next();

  try {
    response.headers.set('x-trace-id', traceID);
  } catch {
    // a response built by Response.redirect or Response.error carries immutable headers; those
    // still correlate through the request log lines, so pass them through unstamped
  }

  return response;
}

function runWithServerSpan(
  scope: TraceScope,
  request: Request,
  pathname: string,
  next: () => Promise<Response>,
): Promise<Response> {
  const tracer = trace.getTracer('app-web');
  const carrier = Object.fromEntries(request.headers.entries());
  const parentContext = propagation.extract(context.active(), carrier);

  // The middleware sees no matched-route template, so the span keeps the low-cardinality
  // `HTTP <method>` fallback name and carries the concrete path only as the `url.path` attribute.
  return tracer.startActiveSpan(
    `HTTP ${request.method}`,
    {
      attributes: { 'http.method': request.method, 'url.path': pathname },
      kind: SpanKind.SERVER,
    },
    parentContext,
    async (span) => {
      const traceContext = resolveTraceContext(scope, request);

      try {
        return await scope.withTrace(traceContext, async () => {
          const response = await withTraceIDHeader(traceContext.traceID, next);

          span.setAttribute('http.status_code', response.status);

          if (response.status >= 500) {
            span.setStatus({ code: SpanStatusCode.ERROR });
          }

          return response;
        });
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
}
