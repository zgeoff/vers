import { pickTokenUse } from '@vers/caller';
import type { TokenUse } from '@vers/caller';
import { z } from 'zod';
import type { LinkOptions } from '../types';
import { callAccounts } from './call-accounts';
import type { AccountsRoute } from './types';

const RENEW_BEFORE_MS = 60_000;

const tokenSchema = z.strictObject({
  kind: z.literal('token'),
  token: z.string().min(1),
  accountID: z.string().min(1),
  expiresAtMs: z.int(),
});

const answerSchema = z.discriminatedUnion('kind', [
  tokenSchema,
  z.strictObject({ kind: z.literal('signed-out') }),
]);

type PlayToken = z.output<typeof tokenSchema>;

interface Reading {
  readonly accountID: string;
  readonly answer: Promise<PlayToken | null>;
}

interface TokenSenderOptions {
  readonly accounts: AccountsRoute;
  readonly send: LinkOptions['send'];
}

// Sends each request with a token of the account it is for. The session can be another account's by
// now, through another tab, and the request then gets the 401 of a player with no session.
export function createTokenSender(options: TokenSenderOptions) {
  let held: PlayToken | null = null;
  let reading: Reading | null = null;

  const readToken = async (accountID: string, use: TokenUse) => {
    const answer = await callAccounts(options.accounts, {
      path: `readToken?use=${use}`,
      answer: answerSchema,
    });

    return answer.kind === 'token' && answer.accountID === accountID ? answer : null;
  };

  const renewPlayToken = async (accountID: string) => {
    held = null;

    // calls that need one at the same moment share it
    if (reading?.accountID !== accountID) {
      reading = { accountID, answer: readToken(accountID, 'play') };
    }

    const own = reading;

    try {
      const token = await own.answer;

      if (reading === own) {
        held = token;
      }

      return token;
    } finally {
      if (reading === own) {
        reading = null;
      }
    }
  };

  const pickHeld = (accountID: string) =>
    held?.accountID === accountID &&
    held.expiresAtMs - options.accounts.clock.now() > RENEW_BEFORE_MS
      ? held
      : null;

  const sendWith = (request: Request, token: PlayToken | null) => {
    if (!token) {
      return Promise.resolve(new Response(null, { status: 401 }));
    }

    const headers = new Headers(request.headers);

    headers.set('authorization', `Bearer ${token.token}`);

    return options.send(new Request(request, { headers }));
  };

  const sendPlay = async (accountID: string, request: Request) => {
    const known = pickHeld(accountID);

    if (known) {
      const reply = await sendWith(request.clone(), known);

      if (reply.status !== 401) {
        return reply;
      }

      // another call may have renewed it meanwhile
      if (held === known) {
        held = null;
      }
    }

    const renewed = pickHeld(accountID);

    if (renewed) {
      return sendWith(request, renewed);
    }

    const token = await renewPlayToken(accountID);
    const reply = await sendWith(request, token);

    if (reply.status === 401 && held === token) {
      held = null;
    }

    return reply;
  };

  return (accountID: string) =>
    async (request: Request): Promise<Response> => {
      const use = pickTokenUse(new URL(request.url).pathname.split('/').at(-1) ?? '');

      if (use === 'play') {
        return sendPlay(accountID, request);
      }

      // each of these tokens is for one use
      const token = await readToken(accountID, use);

      return sendWith(request, token);
    };
}
