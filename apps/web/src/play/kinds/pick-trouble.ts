import type { PlayTrouble } from '@vers/game-client/game';
import { match } from 'ts-pattern';

interface WorkerNow {
  readonly kind: 'failed' | 'ready' | 'silent' | 'starting';
  readonly why: string | null;
}

// Why the local game can't play, from how its worker is. A features worker that fails leaves the
// game playable. A browser puts words of its own around the error that the game stopped with.
export function pickTrouble(game: WorkerNow): PlayTrouble | null {
  return match(game)
    .with({ kind: 'failed' }, (failed) =>
      failed.why?.includes('newer') === true ? 'newer' : 'failed',
    )
    .with({ kind: 'silent' }, () => 'silent' as const)
    .with({ kind: 'ready' }, { kind: 'starting' }, () => null)
    .exhaustive();
}
