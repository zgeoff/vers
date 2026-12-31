// Stands between the game and the replay service. After `hold`, it keeps back the proof of each
// fight's end until `release`, and lets everything else through.
export function holdCloses() {
  let replay = '';

  let held: {
    readonly arrived: PromiseWithResolvers<void>;
    readonly released: PromiseWithResolvers<void>;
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

      const answer = await response.arrayBuffer();

      if (held !== null && path === '/services/play' && body.includes('"kind":"close-stage"')) {
        held.arrived.resolve();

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
      const current = {
        arrived: Promise.withResolvers<void>(),
        released: Promise.withResolvers<void>(),
      };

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
      held?.released.resolve();

      await proxy.stop(true);
    },
  };
}
