import type { Step } from '../types';
import { findRunningFight } from './find-running-fight';
import { hasSessionChanged } from './has-session-changed';
import type { PlayMoment, RunningFight } from './types';

export function pickRunningFight(
  running: RunningFight | undefined,
  step: Readonly<Step>,
  before: Readonly<PlayMoment>,
  after: Readonly<PlayMoment>,
): RunningFight | undefined {
  if (running === undefined || isEndedByPlayer(running, step, before, after)) {
    return findRunningFight(after);
  }

  return step.kind === 'open-tab' && step.device === running.device
    ? { ...running, reopenings: running.reopenings + 1 }
    : running;
}

// a tap on a closed tab reaches nothing
function isEndedByPlayer(
  running: Readonly<RunningFight>,
  step: Readonly<Step>,
  before: Readonly<PlayMoment>,
  after: Readonly<PlayMoment>,
): boolean {
  if (hasSessionChanged(before, after)) {
    return true;
  }

  return (
    (step.kind === 'choose-auto-retry' ||
      step.kind === 'start-fight' ||
      step.kind === 'stop-fight') &&
    step.device === running.device &&
    before.devices[running.device].isOpen
  );
}
