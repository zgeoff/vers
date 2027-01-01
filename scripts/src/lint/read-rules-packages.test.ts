import { expect, test } from 'bun:test';
import { readRulesPackages } from './read-rules-packages';

test('it lists each package whose code is built into the rules file', async () => {
  const packages = await readRulesPackages();

  expect(packages.filter((path) => !path.startsWith('modules/effect-'))).toStrictEqual([
    'libs/canonical-json',
    'libs/report',
    'modules/chain',
    'modules/fight',
    'modules/item',
    'modules/rolls',
    'modules/rules',
    'modules/worldmap',
  ]);
});
