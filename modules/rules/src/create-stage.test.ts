import { expect, test } from 'bun:test';
import { buildExampleFight } from '@vers/fight';
import type { FightMoment } from '@vers/fight';
import { createStage } from './index';

test('it tells a listener each moment, an effect included, and plays the same fight', () => {
  const example = buildExampleFight({
    name: 'listener',
    avatar: [
      { stat: 'bleeding/chance', amount: 1_000_000 },
      { stat: 'bleeding/damage', amount: 1000 },
    ],
    encounter: {
      kind: 'waves',
      waves: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -60_000 }] }]],
    },
  });

  const moments: Array<FightMoment> = [];
  const plain = createStage(example.input);

  const heard = createStage(example.input, {
    onMoment(moment) {
      moments.push(moment);
    },
  });

  const steps = plain.advance(60_000);

  expect(heard.advance(60_000)).toStrictEqual(steps);
  expect(heard.readOutcome()).toStrictEqual(plain.readOutcome());

  expect(new Set(moments.map((moment) => moment.kind))).toStrictEqual(
    new Set(['enemies-arrived', 'skill-used', 'hit-finished', 'hurt', 'died']),
  );
});
