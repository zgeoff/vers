import { verifyCaller } from '@vers/caller';
import type { Link } from '@vers/caller';
import { ReplacedError } from '@vers/sqlite';
import { createTraceContext, parseTraceparent } from '@vers/trace';
import { z } from 'zod';
import { handleFeatureCall } from './calls/handle-feature-call';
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

            const player = { accountID: caller.accountID, sessionID: caller.sessionID };

            if (isPlayerRoutes(calls)) {
              return calls.handlePlayerCall(request, player);
            }

            return service === 'features' && path === '/players/call'
              ? handleFeatureCall(calls, player, request)
              : new Response(null, { status: 404 });
          }

          if (caller.kind !== 'service') {
            return new Response(null, { status: 401 });
          }

          if (isServiceRoutes(calls)) {
            return calls.handleServiceCall(request, caller.from);
          }

          return service === 'accounts' &&
            caller.from === 'game' &&
            path === '/services/readSession'
            ? readSession(calls, request)
            : new Response(null, { status: 403 });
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

async function readSession(calls: unknown, request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const args = z.tuple([z.string().min(1)]).safeParse(body);

  if (!args.success) {
    return new Response(null, { status: 400 });
  }

  const session = z.strictObject({ kind: z.enum(['live', 'ended', 'unknown']) });
  const handler = z.function({ input: [z.string()], output: z.promise(session) });

  const handlers = z
    .object({
      services: z.object({
        readSession: handler,
      }),
    })
    .parse(calls);

  const answer = await handlers.services.readSession(...args.data);

  return Response.json(answer);
}

function fail(error: unknown) {
  return new Response(null, { status: error instanceof ReplacedError ? 503 : 500 });
}
