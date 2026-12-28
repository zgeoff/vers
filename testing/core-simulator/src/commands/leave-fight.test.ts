import { expect, test } from 'bun:test';
import { leaveFight } from './leave-fight';

test('it refuses Leave without a tab or saved fight before sending a tap', async () => {
  const device = {
    leaveStage: () => {
      throw new Error('unexpected tap');
    },
  };

  const closed = await leaveFight(undefined, 'a', null);

  expect(closed).toStrictEqual({
    kind: 'refused',
    reason: 'no-avatar-chosen',
  });

  const idle = await leaveFight(device, 'a', null);

  expect(idle).toStrictEqual({
    kind: 'refused',
    reason: 'stage-not-open',
  });
});
