import type { FrameItem } from '../../device/types';

interface ProgressOptions {
  readonly isNextStarting: boolean;

  // how many the whole run has
  readonly stages: number;
}

// The last frame of a fight stays up until the next one of a repeat begins. It says so, because
// nothing on it moves.
export function formatProgress(
  shown: Pick<FrameItem, 'frame' | 'stageID'>,
  options: ProgressOptions,
): string {
  const encounter = shown.frame.encounter;
  const enemies = encounter.enemiesLeft;
  const stageNumber = shown.stageID.split(':').at(-1);

  const stage =
    options.stages > 1 ? `Stage ${Number(stageNumber) + 1} of ${options.stages} · ` : '';

  const left = options.isNextStarting
    ? 'The next fight is about to start'
    : `${enemies} ${enemies === 1 ? 'enemy' : 'enemies'} left`;

  return `${stage}${encounter.progress} · ${left}`;
}
