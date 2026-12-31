import type { ServiceClientOptions } from '@vers/caller/service-client';
import { requestTrace } from './calls/request-trace';
import type { Boot } from './types';

export function createClientOptions(
  boot: Boot,
  to: 'accounts' | 'game' | 'keys' | 'replay',
): ServiceClientOptions {
  const settings = boot.settings;
  const from = settings.service;
  const url = settings.urls[`${to.toUpperCase()}_URL`];

  if (
    (from !== 'features' && from !== 'game') ||
    settings.signingKey === undefined ||
    url === undefined
  ) {
    throw new Error(`Missing settings to call ${to}`);
  }

  // A fight can take longer than a service has to stop, and the next copy plays it again. Any other
  // call is part of one that a player still waits for.
  const cancelled = to === 'replay' && boot.stopping ? [boot.stopping] : [];

  return {
    from,
    origin: new URL(url).origin,
    privateKey: settings.signingKey,
    clock: boot.clock,
    send: (request, timeoutMs) =>
      boot.send
        ? boot.send(request, timeoutMs)
        : fetch(request, {
            signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...cancelled]),
          }),
    readTrace: () => requestTrace.getStore(),
  };
}
