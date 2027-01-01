import { expect, onTestFinished, test } from 'bun:test';
import { checkWorld } from './check-world.ts';
import { startWorld } from './start-world.ts';

test('it gives no verdict when a payment lands during its last reads', async () => {
  const world = await startWorld(5);

  onTestFinished(() => world.stop());

  let hasLanded = false;

  const verdict = await checkWorld(
    {
      ...world,
      checkObservations: () => {
        hasLanded = true;
      },
      readRow: () => ({ ...world.readRow(), settledID: hasLanded ? 'paid-later' : null }),
    },
    'now',
  );

  expect(verdict).toBeNull();
});
