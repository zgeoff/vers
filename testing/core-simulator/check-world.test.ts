import { expect, onTestFinished, test } from 'bun:test';
import { checkWorld } from './check-world.ts';
import { startWorld } from './start-world.ts';

async function setupTest() {
  const world = await startWorld(5);

  onTestFinished(() => world.stop());

  // the world, where something lands while the check reads the laptop's save
  const landDuringRead = (land: () => void): typeof world => ({
    ...world,
    laptop: {
      ...world.laptop,
      store: {
        ...world.laptop.store,
        readUnsent(avatarID) {
          land();

          return world.laptop.store.readUnsent(avatarID);
        },
      },
    },
  });

  return { world, landDuringRead };
}

test('it gives no verdict when a payment lands during its reads', async () => {
  const ctx = await setupTest();

  let isPaid = false;

  const world = ctx.landDuringRead(() => {
    isPaid = true;
  });

  const readRow = () => ({ ...ctx.world.readRow(), settledID: isPaid ? 'paid-later' : null });

  const verdict = await checkWorld({ ...world, readRow }, 'now');

  expect(verdict).toBeNull();
});

test('it gives no verdict when goods move during its reads', async () => {
  const ctx = await setupTest();

  const before = { items: [], counts: [] };
  const batches = [...ctx.world.batches];

  const world = ctx.landDuringRead(() => {
    batches.push({ key: 'sale', feature: 'trial', moves: [], consents: [], before, after: before });
  });

  const verdict = await checkWorld({ ...world, batches }, 'now');

  expect(verdict).toBeNull();
});
