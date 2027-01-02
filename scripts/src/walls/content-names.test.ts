import { expect, test } from 'bun:test';
import { collectLeaving, dropContent, pickContentLines } from './content-names';

test('#dropContent leaves out the smallest listed entry that holds the name', () => {
  const content = {
    enemies: [{ id: 'wolf', lines: [{ stat: 'flame/power', amount: 1 }, { stat: 'fight/life' }] }],
    affixes: [
      { name: 'hot', line: { stat: 'flame/power' } },
      { name: 'keen', group: 'damage' },
    ],
    stats: ['flame/power', 'flames/power'],
  };

  expect(dropContent(content, collectLeaving(['flame'], {})).content).toStrictEqual({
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

  expect(dropContent(content, collectLeaving(['flame'], {})).content).toStrictEqual({
    affixes: [{ name: 'keen' }],
    crafts: [{ name: 'smith/sharpen', change: { kind: 'add', affixes: ['keen'] } }],
    skills: [{ id: 'flame' }],
  });
});

test("#dropContent leaves out the title of an effect that went, and no other effect's", () => {
  const frost = { id: 'frost', title: 'Frost', kind: 'debuff' };
  const content = { effects: [{ id: 'flame', title: 'Flame', kind: 'debuff' }, frost] };

  expect(dropContent(content, collectLeaving(['flame'], {})).content).toStrictEqual({
    effects: [frost],
  });
});

test('#dropContent leaves out the title of an effect from content that a file nests', () => {
  const document = { content: { effects: [{ id: 'flame', title: 'Flame', kind: 'debuff' }] } };

  expect(dropContent(document, collectLeaving(['flame'], {})).content).toStrictEqual({
    content: { effects: [] },
  });
});

test('#dropContent leaves out a mark that only the feature paid, and what dropped for it alone', () => {
  const claw = { name: 'claw', needs: null };

  const content = {
    counted: [{ name: 'claw' }, { name: 'coin' }, { name: 'hunt' }, { name: 'head' }],
    drops: [
      { enemy: 'wolf', gives: [claw, { name: 'head', needs: 'hunt' }] },
      { enemy: 'bear', gives: [{ name: 'claw', needs: 'hunt' }] },
    ],
  };

  const leaving = collectLeaving(['errand'], { errand: [{ name: 'hunt' }, { name: 'coin' }] });

  expect(dropContent(content, leaving).content).toStrictEqual({
    counted: [{ name: 'claw' }, { name: 'coin' }],
    drops: [
      { enemy: 'wolf', gives: [claw] },
      { enemy: 'bear', gives: [] },
    ],
  });
});

test('#dropContent keeps a mark that another feature still pays', () => {
  const content = {
    counted: [{ name: 'hunt' }, { name: 'head' }],
    drops: [{ enemy: 'wolf', gives: [{ name: 'head', needs: 'hunt' }] }],
  };

  const leaving = collectLeaving(['errand'], {
    errand: [{ name: 'hunt' }],
    stall: [{ name: 'hunt' }],
  });

  expect(dropContent(content, leaving)).toStrictEqual({ content, gone: [] });
});

test('#pickContentLines lists each line that holds the name, with its place', () => {
  const source = '{\n  "group": "flame",\n  "stat": "flame/power",\n  "name": "flames"\n}';

  expect(pickContentLines('content.json', source, collectLeaving(['flame'], {}))).toStrictEqual([
    'content.json:2: "group": "flame",',
    'content.json:3: "stat": "flame/power",',
  ]);
});

test('#pickContentLines lists the mark that only the feature paid, and what dropped for it', () => {
  const source = `{
  "counted": [
    { "name": "head" },
    { "name": "coin" }
  ],
  "gives": [
    { "name": "head", "needs": "hunt" }
  ]
}`;

  const leaving = collectLeaving(['errand'], { errand: [{ name: 'hunt' }, { name: 'coin' }] });

  expect(pickContentLines('content.json', source, leaving)).toStrictEqual([
    'content.json:3: { "name": "head" },',
    'content.json:7: { "name": "head", "needs": "hunt" }',
  ]);
});
