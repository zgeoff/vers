import { createPortClient } from './ports/create-port-client';
import type { AccountMessage, GamePeer } from './types';

const replyTimeoutMs = 5000;

export async function openGamePeer(port: MessagePort): Promise<GamePeer> {
  const account = Promise.withResolvers<string>();

  port.addEventListener('message', (event: MessageEvent<AccountMessage | { kind: 'answered' }>) => {
    if (event.data.kind === 'account') {
      account.resolve(event.data.accountID);
    }
  });

  port.start();

  const accountID = await account.promise;

  return { accountID, send: createPortClient(port, replyTimeoutMs) };
}
