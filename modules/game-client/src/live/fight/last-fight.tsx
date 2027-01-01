import type { ShownAvatar } from '@vers/device-contract';
import { LastFightPanel } from '../../fight';
import type { RunOutcome } from './types';
import { useFightOutcome } from './use-fight-outcome';

interface LastFightProps {
  readonly avatar: ShownAvatar;
  readonly outcome: RunOutcome;
}

export function LastFight(props: Readonly<LastFightProps>) {
  const shown = useFightOutcome(props.avatar, props.outcome);

  return <LastFightPanel outcome={shown} />;
}
