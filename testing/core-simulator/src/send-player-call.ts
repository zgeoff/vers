import type { GameClient } from '@vers/device';
import type { PlayerCalls } from '@vers/play/contract';
import { isFenced } from './create-network.ts';

export class InterruptedCallError extends Error {
  override name = 'InterruptedCallError';
}

interface Client {
  origin: string;
  send?: (request: Request) => Promise<Response>;
  appNumber: number;
  token: string;
}

export function sendPlayerCall<K extends keyof PlayerCalls>(
  client: Client,
  name: K,
  args: Parameters<GameClient[K]>,
): Promise<Awaited<ReturnType<PlayerCalls[K]>>>;

export function sendPlayerCall(
  client: Client,
  name: 'call',
  args: ReadonlyArray<unknown>,
): Promise<unknown>;

export async function sendPlayerCall(
  client: Client,
  name: string,
  args: ReadonlyArray<unknown>,
): Promise<unknown> {
  const origin = client.origin;
  const appNumber = client.appNumber;
  const token = client.token;

  const url = new URL(`/players/${name}`, origin);

  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.origin !== origin ||
    !Number.isSafeInteger(appNumber)
  ) {
    throw new Error('Expected a local game and device build');
  }

  const request = new Request(url.href, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'x-vers-app': String(appNumber),
    },
    body: JSON.stringify(args),
    redirect: 'error',
    ...(client.send ? {} : { signal: AbortSignal.timeout(3000) }),
  });

  const response = client.send ? await client.send(request) : await fetch(request);

  if (response.status !== 200) {
    if (isFenced(response)) {
      throw new InterruptedCallError(`${name} ${response.status}`);
    }

    throw new Error(`${name} ${response.status}`);
  }

  return response.json();
}
