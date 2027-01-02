import { match } from 'ts-pattern';
import type { TroubleMessage, WorkerState } from './types';

// Why the local game can't play, from how its worker is. A features worker that fails leaves the
// game playable.
export function pickTrouble(game: WorkerState): TroubleMessage['trouble'] {
  return match(game)
    .with({ kind: 'failed' }, (failed) =>
      pickErrorLine(failed.why)?.includes('newer') === true ? 'newer' : 'failed',
    )
    .with({ kind: 'silent' }, () => 'silent' as const)
    .with({ kind: 'ready' }, { kind: 'starting' }, () => null)
    .exhaustive();
}

// A browser puts words of its own around the error that a worker stopped with. Bun puts some of the
// worker's code around it, and the error on a line of its own.
function pickErrorLine(why: string | null) {
  return why?.split('\n').find((text) => text.startsWith('error: ')) ?? why;
}
