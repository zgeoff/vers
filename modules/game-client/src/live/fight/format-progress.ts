import { match } from 'ts-pattern';
import type { FrameItem } from '../../device/types';

export function formatProgress(shown: Pick<FrameItem, 'end' | 'frame'>): string {
  const frame = shown.frame;

  const left = frame.fighters.filter(
    (fighter) => !fighter.id.startsWith('avatar-') && fighter.lifeMilli > 0,
  ).length;

  return match(frame.encounter)
    .with({ kind: 'waves' }, (encounter) => {
      const cleared = shown.end === 'won' ? encounter.groups : encounter.group;

      return `${cleared} of ${encounter.groups} waves cleared · ${left} enemies left`;
    })
    .with({ kind: 'arrivals' }, (encounter) => {
      const leftMs = Math.max(0, encounter.endsAtMs - frame.atMs);

      return `${Math.ceil(leftMs / 1000)} s left · ${left} enemies left`;
    })
    .exhaustive();
}
