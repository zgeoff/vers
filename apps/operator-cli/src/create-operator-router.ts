import { implement } from '@orpc/server';
import { operatorContract } from '@vers/game-contract/operator';
import type { ToolCalls } from '@vers/play/contract';
import { match } from 'ts-pattern';
import { rankLeavers } from './fights/rank-leavers';
import { readFights } from './fights/read-fights';

type OperatorCalls = Pick<ToolCalls, 'fights' | 'holds'>;

export function createOperatorRouter(openGame: () => Promise<OperatorCalls>) {
  const os = implement(operatorContract);

  return {
    fights: {
      rankLeavers: os.fights.rankLeavers.handler(async () => {
        const game = await openGame();
        const fights = await readFights(game.fights);

        const ranking = rankLeavers(fights);

        return { ...ranking, avatars: [...ranking.avatars] };
      }),
    },
    holds: {
      list: os.holds.list.handler(async () => {
        const game = await openGame();

        return game.holds.list();
      }),
      retry: os.holds.retry.handler(async (options) => {
        const input = options.input;

        const named =
          input.avatar === undefined
            ? { version: input.rulesVersion ?? 0 }
            : { avatar: input.avatar };

        const game = await openGame();
        const answer = await game.holds.retry(named);

        return match(answer)
          .with({ kind: 'retried' }, (done) => ({ retried: done.retried }))
          .with({ kind: 'not-held' }, (refused) => {
            throw options.errors.NOT_HELD({ data: { held: [...refused.held] } });
          })
          .exhaustive();
      }),
    },
  };
}
