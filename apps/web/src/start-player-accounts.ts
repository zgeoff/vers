import { createPlayerAccountsClient } from '@vers/accounts-http';
import { findSpanTraceContext, findTraceContext } from '@vers/service-utils';
import { systemClock } from '@zgeoff/std';
import type { PlayerAccounts } from './account-calls/types';
import { serviceDispatcher } from './lib/rpc/service-dispatcher';
import type { ServiceFetchInit } from './lib/rpc/types';

interface PlayerAccountsSettings {
  readonly ACCOUNTS_SERVICE_URL?: string | undefined;
  readonly SIGNING_KEY?: string | undefined;
}

// null until the web server has a key of its own for the new game's calls
export function startPlayerAccounts(settings: PlayerAccountsSettings): PlayerAccounts | null {
  if (settings.SIGNING_KEY === undefined) {
    return null;
  }

  if (settings.ACCOUNTS_SERVICE_URL === undefined) {
    throw new Error('Set ACCOUNTS_SERVICE_URL to the address of the accounts service.');
  }

  return createPlayerAccountsClient({
    from: 'web',
    origin: new URL(settings.ACCOUNTS_SERVICE_URL).origin,
    privateKey: settings.SIGNING_KEY,
    clock: systemClock,
    send: (request, timeoutMs) => {
      const init: ServiceFetchInit = {
        dispatcher: serviceDispatcher,
        signal: AbortSignal.timeout(timeoutMs),
      };

      return fetch(request, init);
    },
    readTrace: () => findSpanTraceContext() ?? findTraceContext(),
  });
}
