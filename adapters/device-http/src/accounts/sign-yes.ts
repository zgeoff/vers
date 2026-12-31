import type { GameAnswer } from '@vers/device';
import type { ServerCalls } from '@vers/device-contract';
import { consentSchema } from '@vers/ledger-contract';
import type { Consent } from '@vers/ledger-contract';
import { z } from 'zod';
import { readGameAnswer } from '../read-game-answer';
import { callAccounts } from './call-accounts';
import type { AccountsRoute } from './types';

const answerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('signed'), consent: consentSchema }),
  z.strictObject({ kind: z.literal('signed-out') }),
]);

type YesInput = Parameters<ServerCalls['signYes']>[0]['input'];

// Asks for the player's signature. It names the account of the session, so one for another account's
// avatar pays for nothing.
export async function signYes(route: AccountsRoute, yes: YesInput): Promise<GameAnswer<Consent>> {
  const reply = await readGameAnswer(
    callAccounts(route, { path: 'signYes', body: yes, answer: answerSchema }),
  );

  if (reply.kind !== 'answered') {
    return reply;
  }

  return reply.value.kind === 'signed'
    ? { kind: 'answered', value: reply.value.consent }
    : { kind: 'session-expired' };
}
