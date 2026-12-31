import { expect, test } from 'bun:test';
import { buildExampleFight, createStage, defineEffect } from '@vers/fight';
import { checkEffectExamples } from './check-effect-examples';

test('it refuses an example whose effect changes nothing', () => {
  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/damage'],
    start: 0,
    react: () => null,
  });

  const example = buildExampleFight({
    name: 'unchanged',
    avatar: [],
    encounter: { kind: 'waves', waves: [[{ kind: 'wolf', lines: [] }]] },
  });

  expect(checkEffectExamples([{ effect, examples: [example] }], createStage)).toStrictEqual([
    { check: 10, message: 'fight needs an example whose end or length changes without it.' },
    {
      check: 10,
      message: 'fight needs an example whose end or length changes with fight/damage at zero.',
    },
  ]);
});

test('it refuses an unused stat even when the effect changes the end', () => {
  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/damage'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'enemies-arrived'
        ? { state, moves: [{ kind: 'hurt', by: view.self, to: 'avatar-0', amountMilli: 100_000 }] }
        : null,
  });

  const example = buildExampleFight({
    name: 'unused',
    avatar: [{ stat: 'fight/damage', amount: 1 }],
    encounter: { kind: 'waves', waves: [[{ kind: 'wolf', lines: [] }]] },
  });

  expect(checkEffectExamples([{ effect, examples: [example] }], createStage)).toContainEqual({
    check: 10,
    message: 'fight needs an example whose end or length changes with fight/damage at zero.',
  });
});

test.each([0, 1, 2])(
  'it detects dependence on position %i even when the outcome time stays the same',
  (position) => {
    const example = buildExampleFight({
      name: 'order',
      avatar: [],
      encounter: { kind: 'waves', waves: [[{ kind: 'wolf', lines: [] }]] },
    });

    const first = defineEffect({
      id: 'first',
      stats: ['first/damage'],
      start: 0,
      react: () => null,
    });

    const second = defineEffect({
      id: 'second',
      stats: ['second/damage'],
      start: 0,
      react: () => null,
    });

    const third = defineEffect({
      id: 'third',
      stats: ['third/damage'],
      start: 0,
      react: () => null,
    });

    const faults = checkEffectExamples(
      [
        { effect: first, examples: [example] },
        { effect: second, examples: [] },
        { effect: third, examples: [] },
      ],
      (effects, input) => {
        const stage = createStage(effects, input);

        return {
          ...stage,
          advance: (untilMs) =>
            stage.advance(untilMs).map((step) => ({
              atMs: step.atMs,
              result:
                step.result +
                (position === 2
                  ? effects.map((effect) => effect.id).join(',') === 'first,third,second'
                  : effects[position]?.id),
            })),
        };
      },
    );

    expect(faults).toContainEqual({
      check: 11,
      message: 'first example "order" changed when the effects were shuffled. Sort by effect ID.',
    });
  },
);

test.each([
  { ids: ['a', 'b'], changed: 'ba', traceOnly: true },
  { ids: ['a', 'b', 'c', 'd'], changed: 'bdac', traceOnly: true },
  { ids: ['a', 'b', 'c', 'd', 'e'], changed: 'acbde', traceOnly: false },
  { ids: ['a', 'b', 'c', 'd', 'e'], changed: 'abdce', traceOnly: false },
  { ids: ['a', 'b', 'c', 'd', 'e', 'f'], changed: 'acdbef', traceOnly: true },
])('it detects a change confined to $changed', (row) => {
  const example = buildExampleFight({
    name: 'order',
    avatar: [],
    encounter: { kind: 'waves', waves: [[{ kind: 'wolf', lines: [] }]] },
  });

  const groups = row.ids.map((id) => ({
    effect: defineEffect({ id, stats: [`${id}/damage`], start: 0, react: () => null }),
    examples: id === 'a' ? [example] : [],
  }));

  const faults = checkEffectExamples(groups, (effects, input, options) => {
    const swapped = effects.map((effect) => effect.id).join('') === row.changed;

    const stage = createStage(effects, input, {
      onMoment: (moment) => {
        const observed = swapped && row.traceOnly ? { ...moment, atUs: moment.atUs + 1 } : moment;

        options?.onMoment?.(observed);
      },
    });

    return {
      ...stage,
      readOutcome: () =>
        swapped && !row.traceOnly ? { ...stage.readOutcome(), atMs: 1 } : stage.readOutcome(),
    };
  });

  expect(faults).toContainEqual({
    check: 11,
    message: 'a example "order" changed when the effects were shuffled. Sort by effect ID.',
  });
});
