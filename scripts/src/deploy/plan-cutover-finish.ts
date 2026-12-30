import { isHealthyStarted } from './is-healthy-started';
import type { AppMachine, MachineSweepTarget } from './types';

export type CutoverFinishPlan =
  | { readonly kind: 'none' }
  | { readonly kind: 'finish'; readonly machines: ReadonlyArray<MachineSweepTarget> };

// flyctl's bluegreen marks the green machines ready only once every one passes its checks, then
// cordons and stops the blue ones; a Fly API error after that point fails flyctl with blue machines
// left over. Destroying them finishes the cutover flyctl began.
export function planCutoverFinish(
  machines: ReadonlyArray<AppMachine>,
  greenSHA: string,
): CutoverFinishPlan {
  const green = machines.filter((machine) => machine.gitSHA === greenSHA);
  const blue = machines.filter((machine) => machine.gitSHA !== greenSHA);

  if (
    green.length === 0 ||
    blue.length === 0 ||
    !green.every((machine) => isHealthyStarted(machine))
  ) {
    return { kind: 'none' };
  }

  return {
    kind: 'finish',
    machines: blue.map((machine) => ({ id: machine.id, image: machine.image })),
  };
}
