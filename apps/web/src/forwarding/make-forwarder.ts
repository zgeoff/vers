interface Clock {
  now: () => number;
}

type Targets = Partial<Record<'accounts' | 'features' | 'game', string | undefined>>;

const sensitive = new Set([
  'signIn',
  'startSignUp',
  'checkSignUpCode',
  'finishSignUp',
  'startReset',
  'finishReset',
]);

export function makeForwarder(targets: Targets, clock: Clock, send: typeof fetch) {
  const windows = new Map<string, number>();

  let minute = -1;

  return async (request: Request, address: string) => {
    const source = new URL(request.url);

    const [, prefix, target, ...path] = source.pathname.split('/');

    if (
      prefix !== 'api' ||
      (target !== 'accounts' && target !== 'game' && target !== 'features') ||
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

    const strict = target === 'accounts' && sensitive.has(path[0]);
    const key = String(strict) + address;
    const count = (windows.get(key) ?? 0) + 1;

    windows.set(key, count);

    if (count > (strict ? 10 : 60)) {
      return new Response(null, { status: 429 });
    }

    const destination = new URL(origin);

    destination.pathname = `/players/${path.join('/')}`;
    destination.search = source.search;

    const headers = new Headers(request.headers);

    headers.delete('host');

    if (target !== 'accounts') {
      headers.delete('cookie');
    }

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
      (service !== 'game' && service !== 'accounts' && service !== 'features') ||
      targets[service] === undefined
    ) {
      return next();
    }

    return forward(request, address(request));
  };
}
