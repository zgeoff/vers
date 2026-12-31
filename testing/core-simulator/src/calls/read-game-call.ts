import type { GameAnswer, GameClient } from '@vers/device';
import { createGameClient } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import { readAnswer } from './read-answer.ts';
import type { Peer } from './types.ts';

export function readGameCall<Value>(
  peer: Peer,
  run: (game: GameClient) => Promise<GameAnswer<Value>>,
): Promise<Value> {
  return readAnswer(peer, (options) => {
    const game = createGameClient({ ...options, statNames });

    return run(game);
  });
}
