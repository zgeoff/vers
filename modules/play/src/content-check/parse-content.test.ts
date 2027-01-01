import { expect, test } from 'bun:test';
import type { FightMoment } from '@vers/fight';
import { applyEntry, completeDraft, createCore, createStage } from '@vers/rules';
import type { FactReader, RecordReader } from '@vers/rules';
import invariant from 'tiny-invariant';
import startingContent from '../../starting-content.json';
import { parseContent } from './parse-content';

test('it makes a wolf of the starting content bleed from a jagged sword, for the damage of the avatar', () => {
  const parsed = parseContent(startingContent);

  invariant(parsed.kind === 'parsed');

  const content = parsed.document;
  const jagged = content.items.affixes.find((affix) => affix.name === 'jagged');
  const sword = content.items.bases.find((base) => base.name === 'rusty-sword');
  const given = content.avatar.lines.find((line) => line.stat === 'bleeding/damage');

  invariant(jagged && sword && given);

  const core = createCore();
  const worn = { weapon: 'jagged-sword' };

  const facts: FactReader = {
    read: (key) =>
      key.kind === 'wear'
        ? {
            kind: 'wear',
            id: key.id,
            class: sword.class,
            lines: [...sword.lines, { stat: jagged.line.stat, amount: jagged.line.least }],
            rightID: 'right',
          }
        : {
            kind: 'revealed-node',
            id: key.id,
            seed: '000102030405060708090a0b0c0d0e0f',
            contentsRoll: 0,
          },
  };

  const records: RecordReader = {
    read: (key) => (key.kind === 'build' ? { shape: core.shape, worn, skillID: null } : undefined),
  };

  const input = { content, version: 1, avatarID: 'sage', mapSeed: 0, stage: null, facts, records };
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

  // a tick takes its whole amount, unless it kills
  const ticks = moments.flatMap((moment) =>
    moment.kind === 'hurt' && moment.lost.leftMilli > 0 ? [moment.lost.lostMilli] : [],
  );

  expect(stage.readOutcome().end).toBe('won');
  expect(given.amount).toBePositive();
  expect(ticks).not.toBeEmpty();
  expect(new Set(ticks)).toStrictEqual(new Set([given.amount]));
});
