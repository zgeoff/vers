import { expect, test } from 'bun:test';
import { createGearScenario } from './create-gear-scenario';
import { seedLostRights } from './seed-lost-rights';

test('it leaves the avatar with no right', () => {
  const ctx = createGearScenario();

  ctx.prepare({ itemID: 'sword', rightID: 'right-1' });

  ctx.file.run((tx) => {
    seedLostRights(tx, ctx.avatarID);
  });

  expect(ctx.open().gear).toStrictEqual([]);
});
