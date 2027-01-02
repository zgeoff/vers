import { match } from 'ts-pattern';
import { startAccountsQACall } from '../../start-accounts-qa-call';
import { recordQARequestRefusal } from '../metrics/record-qa-request-refusal';
import { pickQARequestRoute } from './pick-qa-request-route';
import { sendGameQACall } from './send-game-qa-call';
import type { GameQACall, QARequestRefusal, TestAccountsPort } from './types';

export interface SendQARequestOptions {
  readonly configuredToken: string | undefined;

  // null while the web app has no address or no key for the game
  readonly testAccounts: TestAccountsPort | null;
}

const QA_PATH_PREFIX = '/api/qa';
const sendAccountsQACall = startAccountsQACall();

export function sendQARequest(
  request: Request,
  options: Readonly<SendQARequestOptions>,
): Promise<Response> {
  const procedurePath = new URL(request.url).pathname
    .slice(QA_PATH_PREFIX.length)
    .split('/')
    .filter((segment) => segment !== '');

  const route = pickQARequestRoute({
    authorization: request.headers.get('authorization'),
    configuredToken: options.configuredToken,
    procedurePath,
  });

  return match(route)
    .with({ kind: 'refused' }, (refused) => Promise.resolve(sendRefusal(refused.reason)))
    .with({ kind: 'accounts' }, (accounts) => sendAccountsQACall(request, accounts.procedure))
    .with({ kind: 'game' }, (game) => sendGameRequest(request, game.call, options))
    .exhaustive();
}

const REFUSAL_STATUS: Readonly<Record<QARequestRefusal, number>> = {
  disabled: 404,
  malformed: 400,
  'not-qa-user': 403,
  unauthorized: 401,
  'unknown-procedure': 404,
};

function sendRefusal(reason: QARequestRefusal): Response {
  recordQARequestRefusal(reason);

  return new Response(null, { status: REFUSAL_STATUS[reason] });
}

async function sendGameRequest(
  request: Request,
  call: GameQACall,
  options: Readonly<SendQARequestOptions>,
): Promise<Response> {
  if (options.testAccounts === null) {
    return sendRefusal('disabled');
  }

  const sent = await sendGameQACall(request, call, options.testAccounts);

  return match(sent)
    .with({ kind: 'refused' }, (refused) => sendRefusal(refused.reason))
    .with({ kind: 'no-reply' }, () => new Response(null, { status: 503 }))
    .with({ kind: 'answered' }, (answered) => Response.json({ json: answered.answer }))
    .exhaustive();
}
