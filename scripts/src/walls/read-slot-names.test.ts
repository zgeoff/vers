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
  ctx.write('modules/fight/src/swing.ts', "const skill = { id: 'weapon' };");
  ctx.write('apps/web/src/show-worn.tsx', 'export const worn = <b>{build.weapon}</b>;');
  ctx.write('services/accounts/src/tables/queries.ts', 'const id = build.weapon;');
  ctx.write('services/accounts/src/tables/create-rows/index.ts', 'const id = build.weapon;');
  ctx.write('adapters/game-http/src/read-worn.mts', 'const id = build.weapon;');
  ctx.write('services/game/src/check-worn.ts', "if (slot === 'body-armour') refuse();");
  ctx.write('adapters/game-http/src/send-worn.ts', 'const body = { weapon: itemID };');
  ctx.write('modules/game-client/src/gear.tsx', 'export const title = <b>{slot.title}</b>;');

  const named = await readSlotNames(ctx.root, []);

  expect(named).toStrictEqual([
    'adapters/game-http/src/read-worn.mts',
    'adapters/game-http/src/send-worn.ts',
    'apps/web/src/show-worn.tsx',
    'libs/device-contract/src/contract.ts',
    'modules/device/src/read-worn.ts',
    'modules/fight/src/swing.ts',
    'modules/rules/src/pick-build.ts',
    'services/accounts/src/tables/create-rows/index.ts',
    'services/accounts/src/tables/queries.ts',
    'services/game/src/check-worn.ts',
  ]);
});

test('it finds nothing when the content has no slots', async () => {
  const ctx = setupTest();

  ctx.write('modules/play/starting-content.json', '{"gear":{"slots":[]}}');
  ctx.write('modules/rules/src/pick-build.ts', 'export const slots = [];');

  const named = await readSlotNames(ctx.root, []);

  expect(named).toStrictEqual([]);
});

test("it lets a feature write an item's class that shares a slot's name, and no other slot", async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/play/starting-content.json',
    '{"gear":{"slots":[{"id":"weapon","takes":["sword"]},{"id":"vest","takes":["vest"]}]}}',
  );

  ctx.write('modules/stall/src/list-prices.ts', "const prices = [['vest', 15], ['sword', 20]];");
  ctx.write('modules/stall/src/read-worn.ts', 'const id = build.vest;');
  ctx.write('modules/stall/src/wear.ts', "const slot = 'weapon';");
  ctx.write('modules/rules/src/list-classes.ts', "const classes = ['vest', 'sword'];");

  const named = await readSlotNames(ctx.root, ['stall']);

  expect(named).toStrictEqual([
    'modules/rules/src/list-classes.ts',
    'modules/stall/src/read-worn.ts',
    'modules/stall/src/wear.ts',
  ]);
});

test('it leaves tests, migrations and the example fight alone', async () => {
  const ctx = setupTest();

  ctx.write('modules/play/starting-content.json', '{"gear":{"slots":[{"id":"weapon"}]}}');
  ctx.write('modules/play/src/deliver.test.ts', "const slot = 'weapon';");
  ctx.write('modules/play/src/load.test.mts', "const slot = 'weapon';");
  ctx.write('modules/play/src/test-utils/seed-play.ts', "const slot = 'weapon';");
  ctx.write('modules/play/src/tables/wipe-for-gear.ts', "const slot = 'weapon';");
  ctx.write('modules/fight/src/build-example-fight.ts', "const skill = { id: 'weapon' };");

  const named = await readSlotNames(ctx.root, []);

  expect(named).toStrictEqual([]);
});
