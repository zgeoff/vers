import { expect, test } from 'bun:test';
import type { FightMoment } from '@vers/fight';
import { applyEntry, completeDraft, createCore, createStage } from '@vers/rules';
import type { ContentDocument, FactReader, RecordReader } from '@vers/rules';
import { soloFeatureNames } from '@vers/rules/tools';
import invariant from 'tiny-invariant';
import startingContent from '../../starting-content.json';
import { parseContent } from './parse-content';

type Lines = ContentDocument['items']['bases'][number]['lines'];

function setupTest() {
  const parsed = parseContent(startingContent);

  invariant(parsed.kind === 'parsed');

  const content = parsed.document;
  const core = createCore();

  const playIn = (slot: string, itemClass: string, lines: Lines) => {
    const worn = { [slot]: 'worn-item' };

    const facts: FactReader = {
      read: (key) =>
        key.kind === 'wear'
          ? { kind: 'wear', id: key.id, class: itemClass, lines, rightID: 'right' }
          : {
              kind: 'revealed-node',
              id: key.id,
              seed: '000102030405060708090a0b0c0d0e0f',
              contentsRoll: 0,
            },
    };

    const records: RecordReader = {
      read: (key) =>
        key.kind === 'build' ? { shape: core.shape, worn, skillID: null } : undefined,
    };

    const input = {
      content,
      version: 1,
      avatarID: 'sage',
      mapSeed: 0,
      stage: null,
      facts,
      records,
    };

    const run = { kind: 'start', activityID: 'map-fight', nodeID: '0_0' };
    const draft = { kind: 'open-stage', body: { run, marks: [], worn } };
    const opened = applyEntry(input, core, completeDraft(input, core, draft));

    invariant(opened.kind === 'applied' && opened.core.openStage);

    const moments: Array<FightMoment> = [];

    const stage = createStage(opened.core.openStage.input, {
      onMoment: (moment) => {
        moments.push(moment);
      },
    });

    stage.advance(opened.core.openStage.input.maximumMs);

    const losses = moments.filter((moment) => 'lost' in moment && moment.lost.lostMilli > 0);

    return { end: stage.readOutcome().end, losses };
  };

  return { content, playIn };
}

test.each([
  ...soloFeatureNames.map((feature) => ({ feature, kind: 'parsed' }) as const),
  { feature: 'nobody', kind: 'invalid' } as const,
])('it calls content with a recipe of $feature $kind', (row) => {
  const craft = {
    name: `${row.feature}/edge`,
    title: 'Edge',
    fits: ['sword'],
    price: [{ name: 'gold', amount: 50 }],
    change: { kind: 'add', affixes: ['keen'] },
  };

  const items = { ...startingContent.items, crafts: [craft] };
  const parsed = parseContent({ ...startingContent, items });

  expect(parsed.kind).toBe(row.kind);
});

test.each(startingContent.items.affixes)(
  'it lets the least $name item of the starting content change a fight that the avatar wins',
  (row) => {
    const ctx = setupTest();
    const affix = ctx.content.items.affixes.find((item) => item.name === row.name);

    invariant(affix);

    const base = ctx.content.items.bases.find((item) => affix.fits.includes(item.class));

    invariant(base);

    const slot = ctx.content.gear.slots.find((item) => item.takes.includes(base.class));

    invariant(slot);

    const plain = ctx.playIn(slot.id, base.class, base.lines);

    const changed = ctx.playIn(slot.id, base.class, [
      ...base.lines,
      { stat: affix.line.stat, amount: affix.line.least },
    ]);

    expect(changed.end).toBe('won');
    expect(changed.losses).not.toStrictEqual(plain.losses);
  },
);
