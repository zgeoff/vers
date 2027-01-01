import { implement } from '@orpc/server';
import { operatorContract } from '@vers/game-contract/operator';
import type { ToolCalls } from '@vers/play/contract';
import { match } from 'ts-pattern';

export function createOperatorRouter(openHolds: () => Promise<ToolCalls['holds']>) {
  const os = implement(operatorContract);

  return {
    holds: {
      list: os.holds.list.handler(async () => {
        const holds = await openHolds();

        return holds.list();
      }),
      retry: os.holds.retry.handler(async (options) => {
        const input = options.input;

        const named =
          input.avatar === undefined
            ? { version: input.rulesVersion ?? 0 }
            : { avatar: input.avatar };

        const holds = await openHolds();
        const answer = await holds.retry(named);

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
