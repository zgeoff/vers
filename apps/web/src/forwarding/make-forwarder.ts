interface Clock {
  now: () => number;
}

type Targets = Partial<Record<'features' | 'game', string | undefined>>;

// a catch-up of a time away makes several calls for each fight, and a refused one looks to the
// player like a lost connection
const CALLS_PER_MINUTE = 600;

export function makeForwarder(targets: Targets, clock: Clock, send: typeof fetch) {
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

    const current = Math.floor(clock.now() / 60_000);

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

    const headers = new Headers(request.headers);

    headers.delete('host');
    headers.delete('cookie');

    const body = request.body ? { body: await request.arrayBuffer() } : {};

    return send(destination.href, { method: request.method, ...body, headers, redirect: 'manual' });
  };
}

export function makeForwardingMiddleware(
  targets: Targets,
  address: (request: Request) => string,
  clock: Clock,
  send: typeof fetch,
) {
  const forward = makeForwarder(targets, clock, send);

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
