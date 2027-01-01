import { expect, test } from 'bun:test';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { start, withDevice } from '../../with-device';
import { readOpenStage } from './read-open-stage';

test('it reads the stage of the saved fight', async () => {
  await withDevice({}, async (world, device) => {
    await device.startStage({ ...start, avatarID: world.id });

    const stage = await readOpenStage(world, world.id);

    expect(stage?.id).toBeString();
  });
});

test('it gives no stage while the device lacks the rules of the saved fight', async () => {
  await withDevice({}, async (world, device) => {
    await device.startStage({ ...start, avatarID: world.id });

    const loader = createFakeRulesFiles(new Map());

    const stage = await readOpenStage({ store: world.store, loader }, world.id);

    expect(stage).toBeNull();
  });
});
