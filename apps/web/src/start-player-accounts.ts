import { createPlayerAccountsClient } from '@vers/accounts-http';
import { findActiveTrace } from '@vers/telemetry-otel/trace';
import { buildServiceCallOptions } from './build-service-call-options';

export type PlayerAccounts = ReturnType<typeof startPlayerAccounts>;

export function startPlayerAccounts(address: string, signingKey: string) {
  return createPlayerAccountsClient(
    buildServiceCallOptions(address, signingKey, {
      readTrace: findActiveTrace,
      sendRequest: (request, init) => fetch(request, init),
    }),
  );
}
