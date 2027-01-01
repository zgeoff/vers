import { isRecord } from '@zgeoff/std';
import type { Step } from '../steps/step-schema';
import { stepSchema } from '../steps/step-schema';
import type { DeviceName } from '../types';
import { buildRoll } from './build-roll';
import { STEP_WEIGHTS } from './constants';
import type { Drawn } from './types';

// 8 to 30 random steps, then a fight that the game's own retries must pay. One seed always gives the same steps.
export function pickSteps(seed: number, drawn: Drawn): Array<Step> {
  const roll = buildRoll(seed);
  const pick = <T>(values: ReadonlyArray<T>) => pickOne(values, roll);

  const kinds = Object.entries(STEP_WEIGHTS).flatMap(([kind, weight]) =>
    kind === 'call' && drawn.calls.length === 0 ? [] : Array.from({ length: weight }, () => kind),
  );

  // where the player signed in last. Most steps go there, and a few to the device they left
  let here: DeviceName = 'laptop';

  const offline = new Set<DeviceName>();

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
      const device = roll(4) === 0 ? here : pickOther(here);

      // a device with no connection refuses it, and the account stays where it was
      here = offline.has(device) ? here : device;

      return { device };
    },
    'ship-update': () => ({ part: pick(['content', 'rules']) }),
    'set-connection': () => {
      const at = pickDevice();
      const to = pick(['on', 'on', 'off']);

      if (to === 'off') {
        offline.add(at.device);
      } else {
        offline.delete(at.device);
      }

      return { ...at, to };
    },
    'kill-tab': () => ({ ...pickDevice(), afterSaves: roll(4) }),
    'kill-service': () => ({
      service: pick(['game', 'game', 'features', 'keys', 'replay']),
      afterSaves: roll(4),
    }),
    'lose-reply': () => ({}),
    'delay-reply': () => ({}),
  };

  const steps = Array.from({ length: 8 + roll(23) }, () => {
    const kind = pick(kinds);
    const fields = (shapes[kind] ?? pickDevice)();

    return stepSchema.parse({ kind, ...fields });
  });

  return [{ device: 'laptop', kind: 'open-tab' }, ...steps, { device: here, kind: 'earn-pay' }];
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
