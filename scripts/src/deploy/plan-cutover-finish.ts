import { isHealthyStarted } from './is-healthy-started';
import type { AppMachine, MachineSweepTarget } from './types';

interface CutoverFinishInput {
  readonly machines: ReadonlyArray<AppMachine>;
  readonly sha: string;

  // the image the run pinned, or null when flyctl builds it
  readonly image: string | null;

  // how many machines the fleet held when flyctl started, each of which bluegreen replaces
  readonly replacedCount: number;
}

export type CutoverFinishPlan =
  | { readonly kind: 'none' }
  | { readonly kind: 'complete' }
  | {
      readonly kind: 'finish';
      readonly green: ReadonlyArray<string>;
      readonly blue: ReadonlyArray<MachineSweepTarget>;
    };

// only autostop suspends a machine, so a suspended one was idle, not failing; a stopped one may
// have crashed on start, and holds recovery back
const IDLE_STATES: ReadonlySet<string> = new Set(['suspended']);

// flyctl's bluegreen marks the green machines ready only once every one passes its checks, then
// uncordons them and cordons and stops the blue ones; a Fly API error during those steps fails
// flyctl with the cutover half done. Uncordoning green and destroying blue finishes it.
export function planCutoverFinish(input: CutoverFinishInput): CutoverFinishPlan {
  const green = input.machines.filter((machine) => machine.gitSHA === input.sha);
  const blue = input.machines.filter((machine) => machine.gitSHA !== input.sha);
  const serving = green.filter((machine) => isHealthyStarted(machine));
  const idle = green.filter((machine) => IDLE_STATES.has(machine.state));
  const onImage = green.every((machine) => input.image === null || machine.image === input.image);

  if (
    serving.length === 0 ||
    serving.length + idle.length !== green.length ||
    green.length < input.replacedCount ||
    !onImage
  ) {
    return { kind: 'none' };
  }

  if (blue.length === 0) {
    return { kind: 'complete' };
  }

  return {
    kind: 'finish',
    green: green.map((machine) => machine.id),
    blue: blue.map((machine) => ({ id: machine.id, image: machine.image })),
  };
}
