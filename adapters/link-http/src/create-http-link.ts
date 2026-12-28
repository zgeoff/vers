import { unbuilt, verifyCaller } from '@vers/caller';
import type { CallingService, Link } from '@vers/caller';
import { ReplacedError } from '@vers/sqlite';
import { createTraceContext, parseTraceparent } from '@vers/trace';
import { z } from 'zod';
import { handleFight } from './calls/handle-fight';
import { handleLedger } from './calls/handle-ledger';
import { handlePlayer } from './calls/handle-player';
import { handleReplay } from './calls/handle-replay';
import { requestTrace } from './calls/request-trace';
import { accountReply, reportReply } from './create-service-request';
import type { Boot } from './types';

export function createHTTPLink(boot: Boot & { readonly statNames?: ReadonlyArray<string> }) {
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

          if (path.startsWith('/players/') && ['accounts', 'game', 'features'].includes(service)) {
            return handlePlayer(boot, calls, path.slice(9), request);
          }

          if (!path.startsWith('/services/')) {
            return new Response(null, { status: 404 });
          }

          const caller = await verifyCaller(request, {
            publicKeys: settings.publicKeys,
            to: service,
            nowMs: boot.clock.now(),
          });

          if (caller.kind !== 'service') {
            return new Response(null, { status: 401 });
          }

          if (!canCall(service, caller.from, path.slice(10))) {
            return new Response(null, { status: 403 });
          }

          if (service === 'replay') {
            return path === '/services/play'
              ? handleFight(calls, request, boot.statNames ?? [])
              : handleReplay(calls, request);
          }

          if (service === 'keys') {
            return readKey(calls, path.slice(10), request);
          }

          if (service === 'accounts') {
            return readSession(calls, request);
          }

          if (service === 'game' && path === '/services/readReports') {
            const body: unknown = await request.json().catch(() => null);

            const args = z
              .tuple([z.int().nonnegative(), z.int().positive().max(500)])
              .safeParse(body);

            if (!args.success) {
              return new Response(null, { status: 400 });
            }

            const readReports = z.function({
              input: [z.int(), z.int()],
              output: z.promise(reportReply),
            });

            const handlers = z.object({ services: z.object({ readReports }) }).parse(calls);

            const reports = await handlers.services.readReports(...args.data);

            return Response.json(reports);
          }

          if (service === 'game' && path === '/services/readAccountID') {
            return readAccountID(calls, request);
          }

          if (
            service === 'game' &&
            caller.from === 'features' &&
            path !== '/services/readReports'
          ) {
            return handleLedger(calls, path.slice(10), request);
          }

          return unbuilt();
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

function canCall(service: string, from: CallingService, call: string) {
  if (service === 'keys') {
    return from === 'game' && ['readStageKey', 'readCraftKey', 'readNodeKey'].includes(call);
  }

  if (service === 'replay') {
    return from === 'game' && ['play', 'playChains'].includes(call);
  }

  if (service === 'accounts') {
    return from === 'game' && call === 'readSession';
  }

  if (service !== 'game') {
    return false;
  }

  if (from === 'accounts') {
    return call === 'readAccountID';
  }

  if (from === 'features') {
    return [
      'readAccountID',
      'readReports',
      'openLedger',
      'openAvatarLedger',
      'readCompletion',
    ].includes(call);
  }

  if (from === 'operator') {
    return ['holds/list', 'holds/retry', 'readContent', 'readLive'].includes(call);
  }

  return (
    (from === 'publisher' && call === 'publishContent') ||
    (from === 'release' && call === 'addVersion')
  );
}

const keyCall = z.enum(['readStageKey', 'readCraftKey', 'readNodeKey']);
const id = z.string().regex(/^[A-Za-z0-9_-]+$/u);

const subjects = {
  readStageKey: z.string().regex(/^[0-9a-f]{64}$/u),
  readCraftKey: z.string().regex(/^[0-9a-f]{64}(?::(?:0|[1-9][0-9]*):[A-Za-z0-9_/-]+)?$/u),
  readNodeKey: id,
};

const keyReply = z.union([
  z.object({ kind: z.literal('unknown') }),
  z.object({
    kind: z.literal('key'),
    key: z.instanceof(Uint8Array).refine((key) => key.length === 32),
  }),
]);

async function readKey(calls: unknown, name: string, request: Request) {
  const call = keyCall.parse(name);
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const args = z.tuple([id, subjects[call]]).safeParse(body);

  if (!args.success) {
    return new Response(null, { status: 400 });
  }

  const handler = z
    .object({
      [call]: z.function({ input: [z.string(), z.string()], output: z.promise(keyReply) }),
    })
    .parse(calls)[call];

  const reply = await handler?.(...args.data);

  if (!reply) {
    return unbuilt();
  }

  const result =
    reply.kind === 'unknown' ? reply : { kind: 'key', key: Buffer.from(reply.key).toString('hex') };

  return Response.json(result);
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

const accountArgs = z.tuple([z.string().min(1)]);
const lookup = z.function({ input: accountArgs, output: z.promise(accountReply) });
const accountCalls = z.object({ services: z.object({ readAccountID: lookup }) });

async function readAccountID(calls: unknown, request: Request) {
  const body: unknown = await request.json().catch(() => null);

  const args = accountArgs.safeParse(body);

  if (!args.success) {
    return new Response(null, { status: 400 });
  }

  const answer = await accountCalls.parse(calls).services.readAccountID(...args.data);

  return Response.json(answer);
}

function fail(error: unknown) {
  return new Response(null, { status: error instanceof ReplacedError ? 503 : 500 });
}
