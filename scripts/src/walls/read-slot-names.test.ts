import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readSlotNames } from './read-slot-names';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'slot-names-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  return { root, write };
}

test('it finds code that names a slot of the starting content as a string, a field or a key', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/play/starting-content.json',
    '{"gear":{"slots":[{"id":"weapon"},{"id":"body-armour"}]}}',
  );

  ctx.write('modules/rules/src/pick-build.ts', "const slots = ['helmet', 'body-armour'];");
  ctx.write('modules/device/src/read-worn.ts', 'const id = build.weapon;');
  ctx.write('libs/device-contract/src/contract.ts', 'const worn = { weapon: z.string() };');
  ctx.write('modules/game-client/src/gear.tsx', 'export const title = <b>{slot.title}</b>;');

  const named = await readSlotNames(ctx.root);

  expect(named).toStrictEqual([
    'libs/device-contract/src/contract.ts',
    'modules/device/src/read-worn.ts',
    'modules/rules/src/pick-build.ts',
  ]);
});

test('it finds nothing when the content has no slots', async () => {
  const ctx = setupTest();

  ctx.write('modules/play/starting-content.json', '{"gear":{"slots":[]}}');
  ctx.write('modules/rules/src/pick-build.ts', 'export const slots = [];');

  const named = await readSlotNames(ctx.root);

  expect(named).toStrictEqual([]);
});

test('it leaves tests, migrations, the prices of the shop and the skills of the engine alone', async () => {
  const ctx = setupTest();

  ctx.write('modules/play/starting-content.json', '{"gear":{"slots":[{"id":"weapon"}]}}');
  ctx.write('modules/play/src/deliver.test.ts', "const slot = 'weapon';");
  ctx.write('modules/play/src/test-utils/seed-play.ts', "const slot = 'weapon';");
  ctx.write('modules/play/src/tables/wipe-for-gear.ts', "const slot = 'weapon';");
  ctx.write('modules/shop/src/create-shop-calls.ts', "const prices = [['weapon', 20]];");
  ctx.write('modules/fight/src/build-example-fight.ts', "const skill = { id: 'weapon' };");

  const named = await readSlotNames(ctx.root);

  expect(named).toStrictEqual([]);
});
