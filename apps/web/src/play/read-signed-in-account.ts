import { playerCalls } from '@vers/accounts-contract/player-calls';
import type { SiteAccount } from './types';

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

    const answer = playerCalls.readToken.answer.parse(body);

    return answer.kind === 'token'
      ? { kind: 'signed-in', accountID: answer.accountID }
      : { kind: 'signed-out' };
  } catch {
    return { kind: 'no-answer' };
  }
}
