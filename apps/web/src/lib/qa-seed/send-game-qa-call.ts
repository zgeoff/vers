import { testAccountCalls } from '@vers/game-contract/test-account-calls';
import { toSettledResult } from '@zgeoff/std';
import { match } from 'ts-pattern';
import * as z from 'zod';
import { qaAccountsClient } from '../rpc/clients/qa-accounts-client';
import type { GameQACall, QARequestRefusal, TestAccountsPort } from './types';

type GameQAAnswer =
  | { readonly kind: 'answered'; readonly answer: unknown }
  | { readonly kind: 'no-reply' }
  | { readonly kind: 'refused'; readonly reason: QARequestRefusal };

export async function sendGameQACall(
  request: Request,
  call: GameQACall,
  client: TestAccountsPort,
): Promise<GameQAAnswer> {
  const body = await toSettledResult(request.json());

  if (body.status === 'rejected') {
    return { kind: 'refused', reason: 'malformed' };
  }

  return match(call)
    .with('createTestAvatar', (name) =>
      sendInput(body.value, testAccountCalls[name].input, client.createAvatar),
    )
    .with('resetTestAccount', (name) =>
      sendInput(body.value, testAccountCalls[name].input, client.reset),
    )
    .exhaustive();
}

async function sendInput<Input extends { readonly accountID: string }>(
  body: unknown,
  schema: z.ZodType<Input>,
  send: (input: Input) => Promise<object>,
): Promise<GameQAAnswer> {
  const parsed = z.object({ json: schema }).safeParse(body);

  if (!parsed.success) {
    return { kind: 'refused', reason: 'malformed' };
  }

  const input = parsed.data.json;

  // the game stores no email address, so only the accounts service can tell a test account
  if (!(await qaAccountsClient.hasUser({ id: input.accountID }))) {
    return { kind: 'refused', reason: 'not-qa-user' };
  }

  const answer = await send(input);

  return 'kind' in answer && answer.kind === 'unknown'
    ? { kind: 'no-reply' }
    : { kind: 'answered', answer };
}
