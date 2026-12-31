import { verifyCaller } from '@vers/caller';
import type { Link } from '@vers/caller';
import { ReplacedError } from '@vers/sqlite';
import { createTraceContext, parseTraceparent } from '@vers/trace';
import { requestTrace } from './calls/request-trace';
import { isPlayerRoutes } from './routes/is-player-routes';
import { isServiceRoutes } from './routes/is-service-routes';
import type { Boot } from './types';

export function createHTTPLink(boot: Boot) {
  const settings = boot.settings;
  const service = settings.service;
  let url: URL | undefined;

  const link: Link<unknown> = {
    open: (calls) => {
      const health = { service, release: settings.release, startedAtMs: boot.clock.now() };

      const routeRequest = (request: Request) => {
        const parent = parseTraceparent(request.headers.get('traceparent'));
        const trace = createTraceContext(parent ?? undefined);

        return requestTrace.run(trace, async () => {
          const path = new URL(request.url).pathname;

          if (path === '/health' && request.method === 'GET') {
            return Response.json(health);
          }

          if (request.method !== 'POST') {
            return new Response(null, { status: 404 });
          }

          if (!path.startsWith('/players/') && !path.startsWith('/services/')) {
            return new Response(null, { status: 404 });
          }

          const caller = await verifyCaller(request, {
            publicKeys: settings.publicKeys,
            to: service,
            nowMs: boot.clock.now(),
          });

          if (path.startsWith('/players/')) {
            if (caller.kind !== 'player') {
              return new Response(null, { status: 401 });
            }

            if (!isPlayerRoutes(calls)) {
              return new Response(null, { status: 404 });
            }

            return calls.handlePlayerCall(request, {
              accountID: caller.accountID,
              sessionID: caller.sessionID,
              use: caller.use,
            });
          }

          if (caller.kind !== 'service') {
            return new Response(null, { status: 401 });
          }

          if (isServiceRoutes(calls)) {
            return calls.handleServiceCall(request, caller.from);
          }

          return new Response(null, { status: 403 });
        });
      };

      if (boot.listen) {
        const listener = boot.listen(async (request) => {
          try {
            return await routeRequest(request);
          } catch (error) {
            return fail(error);
          }
        });

        url = listener.url;

        return Promise.resolve({ stop: listener.stop });
      }

      const server = Bun.serve({
        ...(service === 'replay' ? { idleTimeout: 40 } : {}),
        hostname: boot.hostname ?? '::',
        port: settings.port,
        fetch: routeRequest,
        error: fail,
      });

      url = server.url;

      return Promise.resolve({ stop: () => server.stop(false) });
    },
  };

  return {
    link,
    readURL: () => {
      if (!url) {
        throw new Error('Link is closed');
      }

      return url;
    },
  };
}

function fail(error: unknown) {
  return new Response(null, { status: error instanceof ReplacedError ? 503 : 500 });
}
