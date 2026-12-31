import { isRecord } from '@zgeoff/std';

export function holdCloses() {
  let replay = '';

  let held: {
    readonly avatarID: string;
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

      if (
        held !== null &&
        path === '/services/play' &&
        isCloseOf(JSON.parse(body), held.avatarID)
      ) {
        const proof: unknown = JSON.parse(answer);

        clearTimeout(held.timer);

        held.arrived.resolve(proof);

        await held.released.promise;
      }

      return new Response(answer, {
        status: response.status,
        headers: { 'content-type': response.headers.get('content-type') ?? '' },
      });
    },
  });

  return {
    route: (url: string) => {
      replay = url;

      return proxy.url.origin;
    },
    hold: (avatarID: string) => {
      const arrived = Promise.withResolvers<unknown>();

      const timer = setTimeout(() => {
        arrived.resolve("The replay service got no fight's end in 20 seconds");
      }, 20_000);

      const current = { avatarID, arrived, released: Promise.withResolvers<void>(), timer };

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

function isCloseOf(request: unknown, avatarID: string) {
  if (!isRecord(request) || !isRecord(request['json']) || !isRecord(request['json']['entry'])) {
    return false;
  }

  const entry = request['json']['entry'];

  return entry['kind'] === 'close-stage' && entry['avatarID'] === avatarID;
}
