type Send = (request: Request) => Promise<Response>;

export function createNetwork() {
  const addresses = new Map<string, URL>();
  const routes = new Map<string, Send>();

  const send: Send = (request) =>
    routes.get(new URL(request.url).origin)?.(request) ?? Promise.resolve(unavailable());

  const endpoint = (name: string) => {
    const url = addresses.get(name) ?? new URL(`http://127.0.0.1:${10_000 + addresses.size}`);

    addresses.set(name, url);

    let active = true;
    let route: Send | undefined;

    const pending = new Set<() => void>();

    const protect =
      (handle: Send): Send =>
      async (request) => {
        if (!active) {
          return unavailable();
        }

        const interrupted = Promise.withResolvers<Response>();

        const drop = () => {
          interrupted.resolve(unavailable());
        };

        pending.add(drop);

        try {
          return await Promise.race([handle(request), interrupted.promise]);
        } finally {
          pending.delete(drop);
        }
      };

    const fence = () => {
      active = false;

      if (routes.get(url.origin) === route) {
        routes.delete(url.origin);
      }

      for (const drop of pending) {
        drop();
      }

      pending.clear();
    };

    const listen = (handle: Send) => {
      if (!active || routes.has(url.origin)) {
        throw new Error('Listener unavailable');
      }

      route = protect(handle);

      routes.set(url.origin, route);

      return {
        url,
        stop: () => {
          fence();

          return Promise.resolve();
        },
      };
    };

    return { active: () => active, listen, send: protect(send), fence, protect };
  };

  return { send, endpoint };
}

function unavailable() {
  return new Response(null, { status: 503 });
}
