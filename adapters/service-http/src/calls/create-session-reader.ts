import type { Unknown } from '@vers/caller';
import { z } from 'zod';
import { createServiceRequest } from '../create-service-request';
import type { Boot } from '../types';

type SessionAnswer = Unknown | { readonly kind: 'ended' | 'live' };

const sessionReply = z.union([
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.enum(['live', 'ended']) }),
]);

export function createSessionReader(boot: Boot) {
  return async (sessionID: string): Promise<SessionAnswer> => {
    if (boot.settings.urls['ACCOUNTS_URL'] === undefined) {
      return { kind: 'unknown' };
    }

    const request = await createServiceRequest(boot, 'accounts', 'readSession', [sessionID]);
    const body = await sendRequest(boot, request);

    const reply = sessionReply.safeParse(body);

    return reply.success ? reply.data : { kind: 'unknown' };
  };
}

async function sendRequest(boot: Boot, request: Request): Promise<unknown> {
  let response: Response;

  try {
    response = boot.send ? await boot.send(request) : await fetch(request);
  } catch {
    return null;
  }

  if (!response.ok) {
    await response.body?.cancel();

    if (response.status >= 500) {
      return null;
    }

    throw new Error(`accounts refused readSession (${response.status})`);
  }

  try {
    return await response.json();
  } catch {
    return null;
  }
}
