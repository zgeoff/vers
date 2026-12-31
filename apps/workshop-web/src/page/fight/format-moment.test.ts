import { expect, test } from 'bun:test';
import { formatMoment } from './format-moment';

test.each([
  [{ kind: 'enemies-arrived' as const, atSeconds: 0, group: 0 }, 'Group 1 arrives'],
  [
    { kind: 'skill-used' as const, atSeconds: 1, by: 'avatar-0', skill: 'strike' },
    'Avatar uses strike',
  ],
  [
    {
      kind: 'hit-finished' as const,
      atSeconds: 1,
      hit: { by: 'avatar-0', to: 'group-0-enemy-1', id: 0, skill: 'strike', damage: 5 },
      lost: { points: 5, left: 11 },
    },
    'Avatar hits Enemy 1.2 for 5, leaving 11',
  ],
  [
    {
      kind: 'hurt' as const,
      atSeconds: 1,
      by: 'avatar-0',
      to: 'group-0-enemy-1',
      effect: 'bleeding',
      lost: { points: 2, left: 9 },
    },
    'bleeding from Avatar hurts Enemy 1.2 for 2, leaving 9',
  ],
  [
    { kind: 'died' as const, atSeconds: 1, who: 'group-0-enemy-1', by: 'avatar-0' },
    'Enemy 1.2 dies',
  ],
])('it writes %p as %p', (moment, text) => {
  expect(formatMoment(moment)).toBe(text);
});
