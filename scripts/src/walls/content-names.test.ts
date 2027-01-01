import { expect, test } from 'bun:test';
import { dropContent, pickContentLines } from './content-names';

test('#dropContent leaves out the smallest listed entry that holds the name', () => {
  const content = {
    enemies: [{ id: 'wolf', lines: [{ stat: 'flame/power', amount: 1 }, { stat: 'fight/life' }] }],
    affixes: [
      { name: 'hot', line: { stat: 'flame/power' } },
      { name: 'keen', group: 'damage' },
    ],
    stats: ['flame/power', 'flames/power'],
  };

  expect(dropContent(content, ['flame'])).toStrictEqual({
    enemies: [{ id: 'wolf', lines: [{ stat: 'fight/life' }] }],
    affixes: [{ name: 'keen', group: 'damage' }],
    stats: ['flames/power'],
  });
});

test('#pickContentLines lists each line that holds the name, with its place', () => {
  const source = '{\n  "group": "flame",\n  "stat": "flame/power",\n  "name": "flames"\n}';

  expect(pickContentLines('content.json', source, ['flame'])).toStrictEqual([
    'content.json:2: "group": "flame",',
    'content.json:3: "stat": "flame/power",',
  ]);
});
