import { isHealthyStarted } from './is-healthy-started';
import type { AppMachine, MachineSweepTarget } from './types';

export type CutoverFinishPlan =
  | { readonly kind: 'none' }
  | { readonly kind: 'complete' }
  | {
      readonly kind: 'finish';
      readonly green: ReadonlyArray<string>;
      readonly blue: ReadonlyArray<MachineSweepTarget>;
    };

// the states the proxy's autostop leaves an idle machine in, which say nothing about its health
const IDLE_STATES: ReadonlySet<string> = new Set(['stopped', 'suspended']);

// flyctl's bluegreen marks the green machines ready only once every one passes its checks, then
// uncordons them and cordons and stops the blue ones; a Fly API error during those steps fails
// flyctl with the cutover half done. Uncordoning green and destroying blue finishes it.
export function planCutoverFinish(
  machines: ReadonlyArray<AppMachine>,
  greenSHA: string,
): CutoverFinishPlan {
  const green = machines.filter((machine) => machine.gitSHA === greenSHA);
  const blue = machines.filter((machine) => machine.gitSHA !== greenSHA);
  const serving = green.filter((machine) => isHealthyStarted(machine));
  const idle = green.filter((machine) => IDLE_STATES.has(machine.state));

  if (serving.length === 0 || serving.length + idle.length !== green.length) {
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
