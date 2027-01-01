import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '../../create-world';
import { collectCloseAfter } from './collect-close-after';

test('it finds the entry that ended a fight, and none while it is open', async () => {
  const world = await createWorld({ seed: 3 });

  onTestFinished(() => world.stop());

  await world.run({ kind: 'open-tab', device: 'laptop' });
  await world.run({ kind: 'start-fight', device: 'laptop', place: 0 });

  const open = world.saves();

  await world.run({ kind: 'leave-fight', device: 'laptop' });

  const closed = world.saves();

  const entries = closed
    .flatMap((save) => save.write.links)
    .flatMap((link) => (link.kind === 'entry' ? [link.entry] : []));

  const openID = entries.find((entry) => entry.role === 'opens')?.id ?? '';
  const closeID = entries.find((entry) => entry.role === 'closes')?.id ?? 'no close';

  expect([collectCloseAfter(open, openID), collectCloseAfter(closed, openID)]).toStrictEqual([
    null,
    closeID,
  ]);
});
