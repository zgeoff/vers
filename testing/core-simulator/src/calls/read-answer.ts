import { pickTokenUse } from '@vers/caller';
import type { GameAnswer } from '@vers/device';
import type { LinkOptions } from '@vers/device-http';
import { isFenced } from '../create-network.ts';
import { InterruptedCallError } from './interrupted-call-error.ts';
import { LateCallError } from './late-call-error.ts';
import type { Peer } from './types.ts';

export async function readAnswer<Value>(
  peer: Peer,
  run: (options: LinkOptions) => Promise<GameAnswer<Value>>,
): Promise<Value> {
  let interrupted = false;
  let isLate = false;
  let status: number | null = null;
  const sentAtMs = peer.clock.now();

  const answer = await run({
    url: `${peer.origin}/players`,
    clock: peer.clock,
    send: async (request) => {
      const call = request.url.slice(request.url.lastIndexOf('/') + 1);

      request.signal.addEventListener('abort', () => {
        isLate = status === null || status === 200;
      });

      const token = await peer.createToken(pickTokenUse(call));

      request.headers.set('authorization', `Bearer ${token}`);

      const reply = await peer.send(request);

      status = reply.status;
      interrupted = isFenced(reply);

      return reply;
    },
  });

  if (answer.kind === 'answered') {
    return answer.value;
  }

  const message = `the call got ${answer.kind} (${status})`;

  // simulated time can jump past a call on its way, and the game then finds its session check too old
  const isStale = status === 503 && !interrupted && peer.clock.now() !== sentAtMs;

  if (isLate || isStale) {
    throw new LateCallError(message);
  }

  throw interrupted ? new InterruptedCallError(message) : new Error(message);
}
