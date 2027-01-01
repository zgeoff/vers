import { expect, test } from 'bun:test';
import { describeHold } from './describe-hold';

test.each([
  {
    name: 'one difference',
    differences: [{ path: 'core.xp', proved: 45, sent: 46 }],
    message:
      'Avatar sage is held on rules version 8 since 1970-01-01T00:00:01.000Z: core.xp proved 45, sent 46. Run bun holds list.',
  },
  {
    name: 'several differences',
    differences: [
      { path: 'refused', proved: 'not-revealed', sent: null },
      { path: 'core.xp', proved: 45, sent: 46 },
      { path: 'playedMs', proved: 1, sent: 2 },
    ],
    message:
      'Avatar sage is held on rules version 8 since 1970-01-01T00:00:01.000Z: refused proved "not-revealed", sent null (2 more). Run bun holds list.',
  },
])('it names the avatar, the version, the time and what differs for $name', (row) => {
  const hold = { avatarID: 'sage', version: 8, differences: row.differences, heldSinceMs: 1000 };

  expect(describeHold(hold)).toBe(row.message);
});
