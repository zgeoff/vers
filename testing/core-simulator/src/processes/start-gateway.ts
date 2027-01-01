// An address that a process can call, which passes each call to a service over the simulator's network.
export function startGateway(target: string, send: (request: Request) => Promise<Response>) {
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      // a check of a fight can be held for longer than Bun's own limit for an idle request
      server.timeout(request, 0);

      const address = new URL(request.url);

      const body = request.body === null ? null : await request.arrayBuffer();

      return send(
        new Request(new URL(`${address.pathname}${address.search}`, target).href, {
          method: request.method,
          headers: request.headers,
          body,
        }),
      );
    },
  });

  return { url: server.url.origin, stop: () => server.stop(true) };
}
