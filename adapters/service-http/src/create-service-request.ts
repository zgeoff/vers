import { signServiceToken } from '@vers/caller';
import { buildTraceparent, createTraceContext } from '@vers/trace';
import { requestTrace } from './calls/request-trace';
import type { Boot } from './types';

export async function createServiceRequest(
  boot: Boot,
  to: 'accounts' | 'game' | 'keys' | 'replay',
  call: string,
  body: unknown,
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

  const trace = createTraceContext(requestTrace.getStore());

  return new Request(new URL(`/services/${call}`, origin).href, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      traceparent: buildTraceparent(trace),
    },
    body: JSON.stringify(body),
    redirect: 'error',
    ...(boot.send ? {} : { signal: AbortSignal.timeout(5000) }),
  });
}
