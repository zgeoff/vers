import { isRecord } from '@zgeoff/std';

export function holdCloses() {
  let replay = '';

  let held: {
    readonly arrived: PromiseWithResolvers<unknown>;
    readonly released: PromiseWithResolvers<void>;
    readonly timer: ReturnType<typeof setTimeout>;
  } | null = null;

  const proxy = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    idleTimeout: 60,
    async fetch(request) {
      const path = new URL(request.url).pathname;

      const body = await request.text();

      const response = await fetch(new URL(path, replay), {
        method: 'POST',
        headers: request.headers,
        body,
        redirect: 'error',
      });

      const answer = await response.text();

      if (held !== null && path === '/services/play' && isClose(JSON.parse(body))) {
        const proof: unknown = JSON.parse(answer);

        clearTimeout(held.timer);

        held.arrived.resolve(proof);

        await held.released.promise;
      }

      return new Response(answer, { status: response.status, headers: response.headers });
    },
  });

  return {
    route: (url: string) => {
      replay = url;

      return proxy.url.origin;
    },
    hold: () => {
      const arrived = Promise.withResolvers<unknown>();

      const timer = setTimeout(() => {
        arrived.reject(new Error("The replay service got no fight's end in 20 seconds"));
      }, 20_000);

      const current = { arrived, released: Promise.withResolvers<void>(), timer };

      held = current;

      return {
        arrived: current.arrived.promise,
        release: () => {
          held = null;

          current.released.resolve();
        },
      };
    },
    stop: async () => {
      clearTimeout(held?.timer);
      held?.released.resolve();

      await proxy.stop(true);
    },
  };
}

function isClose(request: unknown) {
  if (!isRecord(request) || !isRecord(request['json']) || !isRecord(request['json']['entry'])) {
    return false;
  }

  return request['json']['entry']['kind'] === 'close-stage';
}
