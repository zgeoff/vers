import { playerCalls } from '@vers/accounts-contract/player-calls';
import type { GameAnswer } from '@vers/device';
import type { ServerCalls } from '@vers/device-contract';
import type { Consent } from '@vers/ledger-contract';
import { readGameAnswer } from '../read-game-answer';
import { callAccounts } from './call-accounts';
import type { AccountsRoute } from './types';

type YesInput = Parameters<ServerCalls['signYes']>[0]['input'];

// Asks for the player's signature. It names the account of the session, so one for another account's
// avatar pays for nothing.
export async function signYes(route: AccountsRoute, yes: YesInput): Promise<GameAnswer<Consent>> {
  const reply = await readGameAnswer(
    callAccounts(route, { path: 'signYes', body: yes, answer: playerCalls.signYes.answer }),
  );

  if (reply.kind !== 'answered') {
    return reply;
  }

  return reply.value.kind === 'signed'
    ? { kind: 'answered', value: reply.value.consent }
    : { kind: 'session-expired' };
}
