import { z } from 'zod';
import type { SiteAccount } from './types';

const answerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('token'), accountID: z.string().min(1) }),
  z.object({ kind: z.literal('signed-out') }),
]);

// The account of the site's session, or that nobody is signed in, or that no answer came in time.
export async function readSignedInAccount(
  send: (path: string, init: RequestInit) => Promise<Response>,
  limitMs: number,
): Promise<SiteAccount> {
  try {
    const response = await send('/api/accounts/readToken?use=play', {
      method: 'POST',
      signal: AbortSignal.timeout(limitMs),
    });

    const body: unknown = await response.json();

    const answer = answerSchema.parse(body);

    return answer.kind === 'token'
      ? { kind: 'signed-in', accountID: answer.accountID }
      : { kind: 'signed-out' };
  } catch {
    return { kind: 'no-answer' };
  }
}
