import type { z } from 'zod';
import { CallStatusError } from '../call-status-error';
import { sendInTime } from '../send-in-time';
import type { AccountsRoute } from './types';

interface AccountsCall<Answer> {
  // the route's name, with its query
  readonly path: string;
  readonly body?: object;
  readonly answer: z.ZodType<Answer>;
}

// Asks one of the web service's routes for the player who is signed in, whom the session names.
export async function callAccounts<Answer>(
  route: AccountsRoute,
  call: AccountsCall<Answer>,
): Promise<Answer> {
  const init: RequestInit = { method: 'POST', credentials: 'same-origin', redirect: 'error' };

  if (call.body) {
    init.body = JSON.stringify(call.body);
    init.headers = { 'content-type': 'application/json' };
  }

  // the race in sendInTime covers the body too, so a reply that stalls ends as one that never came
  const sent = { clock: route.clock, send: (request: Request) => readWhole(route, request) };

  const reply = await sendInTime(sent, `${route.url}/${call.path}`, init);
  const answer: unknown = await reply.json();

  return call.answer.parse(answer);
}

async function readWhole(route: AccountsRoute, request: Request): Promise<Response> {
  const reply = await route.send(request);

  if (reply.status !== 200) {
    throw new CallStatusError(reply.status);
  }

  const body = await reply.text();

  return new Response(body);
}
