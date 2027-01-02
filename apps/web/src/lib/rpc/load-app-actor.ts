import { decodeJwt } from 'jose';
import type { PlayerAccounts } from '../../types';
import type { SessionActorOutcome } from './load-session-actor';

// Whoever the desktop app is signed in as. The accounts service reads the app's session, and names it
// in the token that it signs, which comes straight from there and so needs no check here.
export async function loadAppActor(
  accounts: PlayerAccounts,
  refreshToken: string,
): Promise<SessionActorOutcome> {
  const answer = await accounts.readToken({ refreshToken, use: 'play' });

  if (answer.kind !== 'token') {
    return { kind: 'signed-out' };
  }

  const sessionID = decodeJwt(answer.token)['sid'];

  return typeof sessionID === 'string'
    ? { kind: 'actor', sessionID, userID: answer.accountID }
    : { kind: 'signed-out' };
}
