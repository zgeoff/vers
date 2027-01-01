import type { GameParts, Replay } from '../types';

// The replay service answers `stopped` when the rules crash or run too long. It has no way out to
// an error backend, so the game reports it.
export function reportStops(replay: Replay, reportError: GameParts['reportError']): Replay {
  return {
    async play(fight) {
      const proof = await replay.play(fight);

      if (proof.kind === 'stopped') {
        const version = fight.entry.version;

        reportError(
          new Error(
            `The replay service stopped on a fight of rules version ${version}: ${proof.reason}`,
          ),
        );
      }

      return proof;
    },
    async playChains(rulesFile, chains) {
      const answer = await replay.playChains(rulesFile, chains);

      if (answer.kind === 'stopped') {
        reportError(new Error('The replay service stopped on the chains of a new rules version'));
      }

      return answer;
    },
  };
}
