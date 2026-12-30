import { implement } from '@orpc/server';
import { contract } from '@vers/replay-contract';
import type { ReplayCalls } from './types';

export function createReplayRouter(replay: ReplayCalls) {
  const os = implement(contract);

  return {
    play: os.play.handler((options) => {
      const input = options.input;

      const stageKey =
        input.stageKey === null ? null : Uint8Array.from(Buffer.from(input.stageKey, 'hex'));

      return replay.play({ ...input, stageKey });
    }),
    playChains: os.playChains.handler((options) => {
      const input = options.input;

      return replay.playChains(input.rulesFile, input.chains);
    }),
  };
}
