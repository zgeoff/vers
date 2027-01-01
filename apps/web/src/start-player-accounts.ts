import { createPlayerAccountsClient } from '@vers/accounts-http';
import { findActiveTrace } from '@vers/telemetry-otel/trace';
import type { PlayerAccounts } from './account-calls/types';
import { buildServiceCallOptions } from './build-service-call-options';

export function startPlayerAccounts(address: string, signingKey: string): PlayerAccounts {
  return createPlayerAccountsClient(
    buildServiceCallOptions(address, signingKey, {
      readTrace: findActiveTrace,
      sendRequest: (request, init) => fetch(request, init),
    }),
  );
}
