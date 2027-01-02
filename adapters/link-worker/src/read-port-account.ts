import type { AccountMessage } from './types';

// The account of the save, which the game says once it has started. Call it as soon as the port
// opens, because the game says it once.
export function readPortAccount(port: MessagePort): Promise<string> {
  const account = Promise.withResolvers<string>();

  port.addEventListener('message', (event: MessageEvent<AccountMessage | { kind: 'answered' }>) => {
    if (event.data.kind === 'account') {
      account.resolve(event.data.accountID);
    }
  });

  port.start();

  return account.promise;
}
