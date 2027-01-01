import { isRecord } from '@zgeoff/std';
import type { Step } from '../steps/step-schema';
import { stepSchema } from '../steps/step-schema';
import { buildRoll } from './build-roll';
import { STEP_WEIGHTS } from './constants';
import type { ExampleCall } from './read-example-calls';

const laptop = { device: 'laptop' } as const;

// what the steps draw from, which features and content decide
export interface Drawn {
  readonly calls: ReadonlyArray<ExampleCall>;
  readonly slots: ReadonlyArray<string>;
}

// 8 to 30 random steps, then a fight that the game's own retries must pay. One seed always gives the same steps.
export function pickSteps(seed: number, drawn: Drawn): Array<Step> {
  const roll = buildRoll(seed);
  const pick = <T>(values: ReadonlyArray<T>) => pickOne(values, roll);

  const kinds = Object.entries(STEP_WEIGHTS).flatMap(([kind, weight]) =>
    kind === 'call' && drawn.calls.length === 0 ? [] : Array.from({ length: weight }, () => kind),
  );

  const shapes: Partial<Record<string, () => object>> = {
    'start-fight': () => ({ ...laptop, place: pick([0, 0, 0, 1, 2]) }),
    'pass-time': () => ({ ms: pick([1, 1000, 20_000, 60_000, 60_000, 600_000, 7_200_000]) }),
    wear: () => ({
      ...laptop,
      slot: pick(drawn.slots),
      item: pick(['none', 'drop-0', 'drop-0', 'drop-1', 'drop-2']),
    }),
    call: () => {
      const call = pick(drawn.calls);

      return { ...laptop, ...call, sent: roll(3) === 0 ? changeSent(call.sent) : call.sent };
    },
    settle: () => ({}),
    'set-connection': () => ({ ...laptop, to: pick(['on', 'on', 'off']) }),
    'kill-tab': () => ({ ...laptop, afterSaves: roll(4) }),
    'kill-service': () => ({
      service: pick(['game', 'game', 'features', 'keys', 'replay']),
      afterSaves: roll(4),
    }),
    'lose-reply': () => ({}),
    'delay-reply': () => ({}),
  };

  const steps = Array.from({ length: 8 + roll(23) }, () => {
    const kind = pick(kinds);
    const fields = shapes[kind]?.() ?? laptop;

    return stepSchema.parse({ kind, ...fields });
  });

  return [{ ...laptop, kind: 'open-tab' }, ...steps, { ...laptop, kind: 'earn-pay' }];
}

function pickOne<T>(values: ReadonlyArray<T>, roll: (size: number) => number): T {
  const value = values[roll(values.length)];

  if (value === undefined) {
    throw new Error('Nothing to pick from');
  }

  return value;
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
