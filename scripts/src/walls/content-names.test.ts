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

test('#dropContent leaves out what refers to an entry that went, and keeps a mere namesake', () => {
  const content = {
    affixes: [{ name: 'jagged', line: { stat: 'flame/power' } }, { name: 'keen' }],
    crafts: [
      { name: 'smith/sharpen', change: { kind: 'add', affixes: ['jagged', 'keen'] } },
      { name: 'smith/jag', change: { kind: 'add', affixes: ['jagged'] } },
    ],
    skills: [{ id: 'flame' }],
  };

  expect(dropContent(content, ['flame'])).toStrictEqual({
    affixes: [{ name: 'keen' }],
    crafts: [{ name: 'smith/sharpen', change: { kind: 'add', affixes: ['keen'] } }],
    skills: [{ id: 'flame' }],
  });
});

test("#dropContent leaves out the title of an effect that went, and no other effect's", () => {
  const frost = { id: 'frost', title: 'Frost', kind: 'debuff' };
  const content = { effects: [{ id: 'flame', title: 'Flame', kind: 'debuff' }, frost] };

  expect(dropContent(content, ['flame'])).toStrictEqual({ effects: [frost] });
});

test('#dropContent leaves out the title of an effect from content that a file nests', () => {
  const document = { content: { effects: [{ id: 'flame', title: 'Flame', kind: 'debuff' }] } };

  expect(dropContent(document, ['flame'])).toStrictEqual({ content: { effects: [] } });
});

test('#pickContentLines lists each line that holds the name, with its place', () => {
  const source = '{\n  "group": "flame",\n  "stat": "flame/power",\n  "name": "flames"\n}';

  expect(pickContentLines('content.json', source, ['flame'])).toStrictEqual([
    'content.json:2: "group": "flame",',
    'content.json:3: "stat": "flame/power",',
  ]);
});
