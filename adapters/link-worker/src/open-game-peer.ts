import { createPortClient } from './ports/create-port-client';
import { readPortAccount } from './read-port-account';
import type { GamePeer } from './types';

const replyTimeoutMs = 5000;

export async function openGamePeer(port: MessagePort): Promise<GamePeer> {
  const accountID = await readPortAccount(port);

  return { accountID, send: createPortClient(port, replyTimeoutMs) };
}
