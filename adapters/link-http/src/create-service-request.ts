import { NoReplyError, signServiceToken, unbuilt } from '@vers/caller';
import type { Boot } from './types';

type Peer = 'game' | 'keys' | 'accounts' | 'replay';

export async function createServiceRequest(
  boot: Boot,
  to: Peer,
  call: string,
  args: ReadonlyArray<unknown>,
) {
  const settings = boot.settings;
  const from = settings.service;
  const origin = settings.urls[`${to.toUpperCase()}_URL`];

  if (
    from === 'keys' ||
    from === 'replay' ||
    settings.signingKey === undefined ||
    origin === undefined
  ) {
    throw new Error('Missing peer settings');
  }

  const token = await signServiceToken({
    from,
    to,
    privateKey: settings.signingKey,
    nowMs: boot.clock.now(),
  });

  const timeout = { game: 5000, keys: 2000, accounts: 5000, replay: 35_000 };

  return new Request(new URL(`/services/${call}`, origin).href, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
    redirect: 'error',
    signal: AbortSignal.timeout(timeout[to]),
  });
}

export function createPeerCall(boot: Boot, to: Peer, call: string) {
  return async (...args: Array<unknown>) => {
    const request = await createServiceRequest(boot, to, call, args);

    let response: Response;

    try {
      response = await fetch(request);
    } catch (error) {
      throw new NoReplyError('Peer unavailable', { cause: error });
    }

    await response.body?.cancel();

    if (!response.ok) {
      throw new Error(`${to} refused ${call} (${response.status})`);
    }

    // Each call's response decoder lands with its handler.
    return unbuilt();
  };
}
