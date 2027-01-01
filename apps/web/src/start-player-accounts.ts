import { createPlayerAccountsClient } from '@vers/accounts-http';
import type { PlayerAccounts } from './account-calls/types';
import { buildServiceCallOptions } from './build-service-call-options';

export function startPlayerAccounts(address: string, signingKey: string): PlayerAccounts {
  return createPlayerAccountsClient(
    buildServiceCallOptions(address, signingKey, (request, init) => fetch(request, init)),
  );
}
