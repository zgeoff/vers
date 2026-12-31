import { expect, test } from 'bun:test';
import { pickStep } from './pick-step';

test.each([
  ['forward' as const, { atSeconds: 0, count: 0 }, { atSeconds: 1, count: 1 }],
  ['forward' as const, { atSeconds: 1, count: 1 }, { atSeconds: 1, count: 2 }],
  ['forward' as const, { atSeconds: 1.5, count: 2 }, { atSeconds: 4, count: 3 }],
  ['forward' as const, { atSeconds: 4, count: 3 }, { atSeconds: 5, count: 3 }],
  ['forward' as const, { atSeconds: 5, count: 3 }, null],
  ['back' as const, { atSeconds: 5, count: 3 }, { atSeconds: 4, count: 3 }],
  ['back' as const, { atSeconds: 4, count: 3 }, { atSeconds: 1, count: 2 }],
  ['back' as const, { atSeconds: 1, count: 1 }, { atSeconds: 0, count: 0 }],
  ['back' as const, { atSeconds: 0, count: 0 }, null],
])('it steps %s from %p to %p', (direction, spot, next) => {
  const fight = {
    seconds: 5,
    moments: [
      { kind: 'enemies-arrived' as const, atSeconds: 1, group: 0 },
      { kind: 'skill-used' as const, atSeconds: 1, by: 'avatar-0', skill: 'strike' },
      { kind: 'died' as const, atSeconds: 4, who: 'group-0-enemy-0', by: 'avatar-0' },
    ],
  };

  expect(pickStep(fight, spot, direction)).toStrictEqual(next);
});
