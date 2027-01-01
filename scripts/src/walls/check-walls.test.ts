import { expect, test } from 'bun:test';
import { checkWalls } from './check-walls';

test('it refuses planted violations of each inventory check', () => {
  const faults = checkWalls({
    features: [
      { name: 'guild-and-market', exports: 2, figures: ['quest/kills'], stats: [], kind: 'solo' },
    ],
    retired: [],
    listedNames: { '@vers/play': ['PlayStore', 'Player'] },
    names: { '@vers/play': ['Player', 'readGuild'] },
    inputs: ['deliver.bad'],
    tables: ['x'],
    workshopNames: ['modules/rules/package.json'],
  });

  expect(faults).toStrictEqual([
    { check: 1, message: 'guild-and-market needs one export and a name that was never retired.' },
    { check: 1, message: 'quest/kills must start with guild-and-market/.' },
    {
      check: 2,
      message:
        "@vers/play exports readGuild, which walls.json doesn't list. Keep it inside the package, or list it with bun run walls --write.",
    },
    {
      check: 2,
      message:
        "walls.json lists PlayStore, which @vers/play doesn't export. Keep it inside the package, or list it with bun run walls --write.",
    },
    { check: 3, message: 'deliver.bad takes state. Send choices and IDs only.' },
    { check: 4, message: 'Prefix x with its owner.' },
    {
      check: 9,
      message:
        'modules/rules/package.json names the workshop. Move what only the workshop needs into modules/workshop.',
    },
  ]);
});

test('it refuses a feature with the name of a removed one', () => {
  const faults = checkWalls({
    features: [{ name: 'guild', exports: 1, figures: [], stats: [], kind: 'online' }],
    retired: ['guild'],
    listedNames: {},
    names: {},
    inputs: [],
    tables: [],
    workshopNames: [],
  });

  expect(faults).toStrictEqual([
    { check: 1, message: 'guild needs one export and a name that was never retired.' },
  ]);
});
