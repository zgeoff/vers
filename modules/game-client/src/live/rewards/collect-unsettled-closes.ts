import type { ShownAvatar } from '@vers/device-contract';

// each fight that is over, and that the game has neither paid nor refused yet
export function collectUnsettledCloses(avatar: Pick<ShownAvatar, 'summary'>) {
  return avatar.summary.closes.filter(
    (close) => close.state === 'unsent' || close.state === 'stored',
  );
}
