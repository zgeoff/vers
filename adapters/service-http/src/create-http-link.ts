import { getLogger } from '@logtape/logtape';
import { verifyCaller } from '@vers/caller';
import type { Link } from '@vers/caller';
import { ReplacedError } from '@vers/sqlite';
import { createTraceContext, parseTraceparent } from '@vers/trace';
import { requestTrace } from './calls/request-trace';
import { isPlayerRoutes } from './routes/is-player-routes';
import { isServiceRoutes } from './routes/is-service-routes';
import type { Boot, ReportError } from './types';

export function createHTTPLink(boot: Boot) {
  const settings = boot.settings;
  const service = settings.service;
  let url: URL | undefined;

  const link: Link<unknown> = {
    open: (calls) => {
      const health = { service, release: settings.release, startedAtMs: boot.clock.now() };

      const routeRequest = (request: Request, reportError: ReportError) => {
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

            const player = {
              accountID: caller.accountID,
              sessionID: caller.sessionID,
              use: caller.use,
            };

            return calls.handlePlayerCall(request, player, reportError);
          }

          if (caller.kind !== 'service') {
            return new Response(null, { status: 401 });
          }

          if (isServiceRoutes(calls)) {
            return calls.handleServiceCall(request, caller, reportError);
          }

          return new Response(null, { status: 403 });
        });
      };

      const handleRequest = async (request: Request) => {
        let isReported = false;

        const reportError = (error: unknown) => {
          isReported = true;

          getLogger(['vers', service]).error('A call failed', {
            path: new URL(request.url).pathname,
            error,
          });

          boot.reportError?.(error);
        };

        try {
          const reply = await routeRequest(request, reportError);

          // oRPC answers 500 for a result that it can't write as JSON, and tells nobody
          if (reply.status === 500 && !isReported) {
            reportError(new Error('A call failed after its handler answered'));
          }

          return reply;
        } catch (error) {
          if (error instanceof ReplacedError) {
            return new Response(null, { status: 503 });
          }

          reportError(error);

          return new Response(null, { status: 500 });
        }
      };

      if (boot.listen) {
        const listener = boot.listen(handleRequest);

        url = listener.url;

        return Promise.resolve({ stop: listener.stop });
      }

      const server = Bun.serve({
        ...(service === 'replay' ? { idleTimeout: 40 } : {}),
        hostname: boot.hostname ?? '::',
        port: settings.port,
        fetch: handleRequest,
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
