import { match } from 'ts-pattern';
import type { FrameItem } from '../../device/types';

// The last frame of a fight stays up until the next one of a repeat begins. It says so, because
// nothing on it moves.
export function formatProgress(
  shown: Pick<FrameItem, 'end' | 'frame'>,
  isNextStarting: boolean,
): string {
  const frame = shown.frame;

  const enemies = frame.fighters.filter(
    (fighter) => !fighter.id.startsWith('avatar-') && fighter.lifeMilli > 0,
  ).length;

  const left = isNextStarting
    ? 'The next fight is about to start'
    : `${enemies} ${enemies === 1 ? 'enemy' : 'enemies'} left`;

  return match(frame.encounter)
    .with({ kind: 'waves' }, (encounter) => {
      const cleared = shown.end === 'won' ? encounter.groups : encounter.group;

      return `${cleared} of ${encounter.groups} waves cleared · ${left}`;
    })
    .with({ kind: 'arrivals' }, (encounter) => {
      const leftMs = Math.max(0, encounter.endsAtMs - frame.atMs);

      return `${Math.ceil(leftMs / 1000)} s left · ${left}`;
    })
    .exhaustive();
}
