import { match } from 'ts-pattern';
import type { Step } from '../types';

export function formatStep(step: Step): string {
  return match(step)
    .with({ kind: 'pass-time' }, (pass) => `${pass.durationMs / 1000} s pass`)
    .with({ kind: 'settle' }, () => 'the game settles everything it has')
    .with({ kind: 'settle-one' }, () => 'the game settles the next thing in line')
    .with(
      { kind: 'choose-auto-retry' },
      (choice) => `${choice.device}: auto-retry ${choice.isOn ? 'on' : 'off'}`,
    )
    .with(
      { kind: 'crash-tab' },
      (crash) => `${crash.device}: the tab dies after ${crash.saves} more saves`,
    )
    .with(
      { kind: 'start-fight' },
      (start) => `${start.device}: start a fight at place ${start.place}`,
    )
    .otherwise((other) => `${other.device}: ${other.kind.replaceAll('-', ' ')}`);
}
