import type { ClientContext } from '@orpc/client';
import type { RPCLink } from '@orpc/client/fetch';
import { createSignInLink } from '@vers/accounts-http';
import type { ActingPlayer } from '@vers/caller';
import { findActiveTrace } from '@vers/telemetry-otel/trace';
import { buildServiceCallOptions } from './build-service-call-options';
import { recordServiceCallFailure } from './lib/metrics/record-service-call-failure';
import { SERVICE_URLS } from './lib/rpc/service-urls';
import { env } from './server/env';

export function startSignInLink<Context extends ClientContext>(
  readPlayer: (context: Context) => ActingPlayer | Promise<ActingPlayer | null> | null,
): RPCLink<Context> {
  const options = buildServiceCallOptions(SERVICE_URLS.accounts, env.SIGNING_KEY, {
    readTrace: findActiveTrace,
    sendRequest: async (request, init) => {
      try {
        return await fetch(request, init);
      } catch (error) {
        const isTimeout = error instanceof Error && error.name === 'TimeoutError';
        const reason = isTimeout ? 'timeout' : 'transport';

        recordServiceCallFailure('accounts', reason);
        throw error;
      }
    },
  });

  return createSignInLink(options, readPlayer);
}
