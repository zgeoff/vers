import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { accountsContract } from '@vers/accounts-contract';
import { createSignInLink } from '@vers/accounts-http';
import { systemClock } from '@zgeoff/std';

interface LoadAccountsDeps {
  readonly accountsServiceURL: string;
  readonly webSigningKey: string;
}

interface LoadCallContext {
  readonly actingUserID?: string;
}

export function createLoadAccountsClient(
  deps: Readonly<LoadAccountsDeps>,
): RouterContractClient<typeof accountsContract, LoadCallContext> {
  return createORPCClient(
    createSignInLink<LoadCallContext>(
      {
        from: 'web',
        origin: deps.accountsServiceURL,
        privateKey: deps.webSigningKey,
        clock: systemClock,
        send: (request, timeoutMs) => fetch(request, { signal: AbortSignal.timeout(timeoutMs) }),
        readTrace: () => {},
      },
      (context) =>
        context.actingUserID === undefined
          ? null
          : { accountID: context.actingUserID, sessionID: null },
    ),
  );
}
