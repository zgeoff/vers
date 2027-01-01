import type { ShownAvatar } from '@vers/device-contract';
import type { ComponentProps } from 'react';
import { RunOutcomePanel } from '../../fight';
import type { RunOutcome } from './types';
import { useFightOutcome } from './use-fight-outcome';

interface EndedRunProps extends Omit<ComponentProps<typeof RunOutcomePanel>, 'outcome'> {
  readonly avatar: ShownAvatar;
  readonly outcome: RunOutcome;
}

export function EndedRun(props: Readonly<EndedRunProps>) {
  const { avatar, outcome, ...panelProps } = props;
  const shown = useFightOutcome(avatar, outcome);

  return <RunOutcomePanel {...panelProps} outcome={shown} />;
}
