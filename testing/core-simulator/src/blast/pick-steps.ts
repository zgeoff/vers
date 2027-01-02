import { isRecord } from '@zgeoff/std';
import { isPlayable } from '../steps/is-playable';
import type { Step } from '../steps/step-schema';
import { stepSchema } from '../steps/step-schema';
import type { DeviceName, WorldKind } from '../types';
import { buildRoll } from './build-roll';
import { STEP_WEIGHTS } from './constants';
import type { Drawn } from './types';

// 8 to 30 random steps, then a fight that the game's own retries must pay. One seed always gives the same steps.
export function pickSteps(seed: number, drawn: Drawn, world: WorldKind = 'online'): Array<Step> {
  const roll = buildRoll(seed);
  const pick = <T>(values: ReadonlyArray<T>) => pickOne(values, roll);

  const kinds = Object.entries(STEP_WEIGHTS).flatMap(([kind, weight]) =>
    kind === 'call' && drawn.calls.length === 0 ? [] : Array.from({ length: weight }, () => kind),
  );

  // where the player signed in last. Most steps go there, and a few to the device they left
  let here: DeviceName = 'laptop';
  const pickDevice = () => ({ device: roll(5) === 0 ? pickOther(here) : here });

  const shapes: Partial<Record<string, () => object>> = {
    'start-fight': () => ({ ...pickDevice(), place: pick([0, 0, 0, 1, 2]) }),
    'pass-time': () => ({ ms: pick([1, 1000, 20_000, 60_000, 60_000, 600_000, 7_200_000]) }),
    wear: () => ({
      ...pickDevice(),
      slot: pick(drawn.slots),
      item: pick(['none', 'drop-0', 'drop-0', 'drop-1', 'drop-2']),
    }),
    call: () => {
      const call = pick(drawn.calls);

      return {
        ...pickDevice(),
        ...call,
        sent: roll(3) === 0 ? changeSent(call.sent) : call.sent,
      };
    },
    settle: () => ({}),
    'sign-in': () => {
      here = roll(4) === 0 || world === 'offline' ? here : pickOther(here);

      return { device: here };
    },
    'ship-update': () => ({ part: pick(['content', 'rules']) }),
    'set-connection': () => ({ ...pickDevice(), to: pick(['on', 'on', 'off']) }),
    'set-at-break': () => ({ ...pickDevice(), to: pick(['wait', 'wait', 'go-on']) }),
    'kill-tab': () => ({ ...pickDevice(), afterSaves: roll(4) }),
    'kill-service': () => ({
      service: pick(['game', 'game', 'features', 'keys', 'replay']),
      afterSaves: roll(4),
    }),
    'lose-reply': () => ({}),
    'delay-reply': () => ({}),
  };

  const drawStep = () => {
    const kind = pick(kinds);
    const fields = (shapes[kind] ?? pickDevice)();

    return stepSchema.parse({ kind, ...fields });
  };

  const steps = Array.from({ length: 8 + roll(23) }, () => {
    let step = drawStep();

    while (!isPlayable(world, step)) {
      step = drawStep();
    }

    return step;
  });

  // a paid fight first gives half the runs an item to wear and to sell
  const earned: Array<Step> = roll(2) === 0 ? [{ kind: 'earn-pay' }] : [];

  // the first content has runs of one stage, and the next one has more
  const staged: Array<Step> = roll(2) === 0 ? [{ kind: 'ship-update', part: 'content' }] : [];

  return [
    { device: 'laptop', kind: 'open-tab' },
    ...earned,
    ...staged,
    ...steps,
    { kind: 'earn-pay' },
  ];
}

function pickOne<T>(values: ReadonlyArray<T>, roll: (size: number) => number): T {
  const value = values[roll(values.length)];

  if (value === undefined) {
    throw new Error('Nothing to pick from');
  }

  return value;
}

function pickOther(device: DeviceName): DeviceName {
  return device === 'laptop' ? 'phone' : 'laptop';
}

// the example's call with another ID or amount in its first field that holds one
function changeSent(sent: unknown): unknown {
  if (!isRecord(sent)) {
    return sent;
  }

  for (const [name, value] of Object.entries(sent)) {
    if (typeof value === 'number') {
      return { ...sent, [name]: value + 1 };
    }

    if (typeof value === 'string') {
      return { ...sent, [name]: `${value}-other` };
    }
  }

  return sent;
}
