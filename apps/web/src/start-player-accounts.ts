import { createPlayerAccountsClient } from '@vers/accounts-http';
import type { PlayerAccounts } from './account-calls/types';
import { buildServiceCallOptions } from './build-service-call-options';

interface PlayerAccountsSettings {
  readonly ACCOUNTS_SERVICE_URL?: string | undefined;
  readonly SIGNING_KEY?: string | undefined;
}

export function startPlayerAccounts(settings: PlayerAccountsSettings): PlayerAccounts | null {
  if (settings.SIGNING_KEY === undefined) {
    return null;
  }

  if (settings.ACCOUNTS_SERVICE_URL === undefined) {
    throw new Error('Set ACCOUNTS_SERVICE_URL to the address of the accounts service.');
  }

  return createPlayerAccountsClient(
    buildServiceCallOptions(settings.ACCOUNTS_SERVICE_URL, settings.SIGNING_KEY, (request, init) =>
      fetch(request, init),
    ),
  );
}
