import { unbuilt, verifyCaller } from '@vers/caller';
import type { CallingService, Link } from '@vers/caller';
import type { Boot } from './types';

export function createHTTPLink(boot: Boot) {
  const settings = boot.settings;
  const service = settings.service;
  let url: URL | undefined;

  const link: Link<unknown> = {
    open: () => {
      const health = { service, release: settings.release, startedAtMs: boot.clock.now() };

      const server = Bun.serve({
        hostname: boot.hostname ?? '::',
        port: settings.port,
        fetch: async (request) => {
          const path = new URL(request.url).pathname;

          if (path === '/health' && request.method === 'GET') {
            return Response.json(health);
          }

          if (request.method !== 'POST') {
            return new Response(null, { status: 404 });
          }

          if (path.startsWith('/players/') && ['accounts', 'game', 'features'].includes(service)) {
            return new Response(null, { status: 401 });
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

          return unbuilt();
        },
        error: () => new Response(null, { status: 500 }),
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
    return ['readAccountID', 'readReports', 'openLedger', 'openAvatarLedger'].includes(call);
  }

  if (from === 'operator') {
    return ['holds/list', 'holds/retry', 'readContent', 'readLive'].includes(call);
  }

  return (
    (from === 'publisher' && call === 'publishContent') ||
    (from === 'release' && call === 'addVersion')
  );
}
