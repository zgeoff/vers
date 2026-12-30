import type { GameAnswer, GameClient } from '@vers/device';
import { createGameClient } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import type { Clock } from '@zgeoff/std';
import { isFenced } from '../create-network.ts';
import { InterruptedCallError } from './interrupted-call-error.ts';

interface Peer {
  readonly origin: string;
  readonly send: (request: Request) => Promise<Response>;
  readonly createToken: () => Promise<string>;
  readonly clock: Pick<Clock, 'schedule'>;
}

export async function readGameCall<Value>(
  peer: Peer,
  run: (game: GameClient) => Promise<GameAnswer<Value>>,
): Promise<Value> {
  let interrupted = false;

  const game = createGameClient({
    url: `${peer.origin}/players`,
    statNames,
    clock: peer.clock,
    send: async (request) => {
      const token = await peer.createToken();

      request.headers.set('authorization', `Bearer ${token}`);

      const reply = await peer.send(request);

      interrupted = isFenced(reply);

      return reply;
    },
  });

  const answer = await run(game);

  if (answer.kind === 'answered') {
    return answer.value;
  }

  const message = `the game call got ${answer.kind}`;

  throw interrupted ? new InterruptedCallError(message) : new Error(message);
}
