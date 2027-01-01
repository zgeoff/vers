import { buildTraceparent, createTraceContext } from '@vers/trace';
import type { TraceContext } from '@vers/trace';

interface Clock {
  now: () => number;
}

interface ForwarderParts {
  readonly clock: Clock;
  readonly readTrace: () => TraceContext | null;
  readonly send: typeof fetch;
}

type Targets = Partial<Record<'features' | 'game', string | undefined>>;

// a catch-up of a time away makes several calls for each fight, and a refused one looks to the
// player like a lost connection
const CALLS_PER_MINUTE = 600;

export function makeForwarder(targets: Targets, parts: ForwarderParts) {
  const windows = new Map<string, number>();

  let minute = -1;

  return async (request: Request, address: string) => {
    const source = new URL(request.url);

    const [, prefix, target, ...path] = source.pathname.split('/');

    if (
      prefix !== 'api' ||
      (target !== 'game' && target !== 'features') ||
      path[0] === undefined ||
      path[0].length === 0
    ) {
      return new Response(null, { status: 404 });
    }

    const origin = targets[target];

    if (origin === undefined || origin.length === 0) {
      return new Response(null, { status: 503 });
    }

    const current = Math.floor(parts.clock.now() / 60_000);

    if (current !== minute) {
      windows.clear();

      minute = current;
    }

    const count = (windows.get(address) ?? 0) + 1;

    windows.set(address, count);

    if (count > CALLS_PER_MINUTE) {
      return new Response(null, { status: 429 });
    }

    const destination = new URL(origin);

    destination.pathname = `/players/${path.join('/')}`;
    destination.search = source.search;

    const body = request.body ? { body: await request.arrayBuffer() } : {};
    const headers = pickSentHeaders(request.headers);

    // this server's own span is the parent, and its trace continues the caller's
    const trace = parts.readTrace() ?? createTraceContext();

    headers.set('traceparent', buildTraceparent(trace));

    const reply = await parts.send(destination.href, {
      method: request.method,
      ...body,
      headers,
      redirect: 'manual',
    });

    return buildDecodedReply(reply);
  };
}

// the rest describe the browser's own connection, and Node's fetch throws on some of them
const SENT_HEADERS = ['authorization', 'content-type', 'x-vers-app'];

function pickSentHeaders(given: Headers): Headers {
  const headers = new Headers();

  for (const name of SENT_HEADERS) {
    const value = given.get(name);

    if (value !== null) {
      headers.set(name, value);
    }
  }

  return headers;
}

// Fly's proxy compresses a service's reply, and fetch decodes the body but leaves the headers that
// describe the compressed one
function buildDecodedReply(reply: Response): Response {
  const headers = new Headers([...reply.headers]);

  headers.delete('content-encoding');
  headers.delete('content-length');

  return new Response(reply.body, { headers, status: reply.status });
}

export function makeForwardingMiddleware(
  targets: Targets,
  address: (request: Request) => string,
  parts: ForwarderParts,
) {
  const forward = makeForwarder(targets, parts);

  return (request: Request, next: () => Promise<Response>) => {
    const [, prefix, service] = new URL(request.url).pathname.split('/');

    if (
      prefix !== 'api' ||
      (service !== 'game' && service !== 'features') ||
      targets[service] === undefined
    ) {
      return next();
    }

    return forward(request, address(request));
  };
}
