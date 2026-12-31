import { expect, test } from 'bun:test';
import { buildCoordHashUnit, isNodeSelectable } from '@vers/worldmap';
import * as rules from './index';
import { buildContent } from './test-utils/chains/build-content';
import type { ApplyInput, EntryDraft } from './types';

function setupTest() {
  const input: ApplyInput = {
    content: buildContent(),
    version: 7,
    avatarID: 'avatar1',
    mapSeed: 0,
    stage: null,
    facts: {
      read: (key) => ({ ...key, seed: '000102030405060708090a0b0c0d0e0f', contentsRoll: 7 }),
    },
    records: {
      read: () => new Map<string, string>().get('0_0'),
    },
  };

  const tap = {
    kind: 'open-stage',
    body: { run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' }, marks: [] },
  };

  const mark = { name: 'hunt', grantID: 'grant1' };

  const malformed: ReadonlyArray<EntryDraft> = [
    { kind: '__proto__', body: null },
    { kind: 'constructor', body: null },
    { kind: 'open-stage', body: null },
    { ...tap, body: { ...tap.body, extra: 1 } },
    { ...tap, body: { ...tap.body, run: { ...tap.body.run, nodeID: '01_0' } } },
    { ...tap, body: { ...tap.body, marks: [mark, mark] } },
    { ...tap, body: { ...tap.body, marks: [mark, { ...mark, name: 'abc' }] } },
    {
      ...tap,
      body: {
        ...tap.body,
        marks: Array.from({ length: 21 }, (_, index) => ({ ...mark, name: String(100 + index) })),
      },
    },
    { kind: 'close-stage', body: { stageID: '0_0:0:0', lastStepID: null, end: 'ended', atMs: -1 } },
    { kind: 'close-stage', body: { stageID: '01_0:0:0', lastStepID: null, end: 'ended', atMs: 1 } },
    {
      kind: 'close-stage',
      body: { stageID: '0_0:999999999999999999999:0', lastStepID: null, end: 'ended', atMs: 1 },
    },
    {
      kind: 'close-stage',
      body: { stageID: '0_0:0:0', lastStepID: null, end: 'left', atMs: 5, extra: true },
    },
  ];

  return { input, tap, malformed };
}

test.each(setupTest().malformed)('it rejects malformed $kind before any lookup', (draft) => {
  const core = rules.createCore();
  const context = setupTest().input;

  expect([
    rules.collectFacts(core, draft),
    rules.collectReads(context, core, draft),
    rules.completeDraft(context, core, draft),
    rules.applyEntry(context, core, draft),
  ]).toStrictEqual([[], [], draft, { kind: 'refused', reason: 'malformed' }]);
});

test('it names the origin and neighbours and completes a level two start', () => {
  const input = setupTest().input;
  const tap = setupTest().tap;
  const core = { ...rules.createCore(), xp: 120 };

  expect(rules.collectFacts(core, tap)).toStrictEqual([{ kind: 'revealed-node', id: '0_0' }]);

  expect(rules.collectReads(input, core, tap)).toStrictEqual(
    ['0_0', '-1_0', '-1_1', '0_-1', '0_1', '1_-1', '1_0'].map((id) => ({ kind: 'node', id })),
  );

  expect(rules.completeDraft(input, core, tap)).toStrictEqual({
    ...tap,
    body: {
      ...tap.body,
      build: {
        level: 2,
        lines: [{ stat: 'fight/life', amount: 220_000 }],
        skills: [{ id: 'weapon', damageMilli: 15_000, attackMs: 1250 }],
      },
      condition: { lifeMilli: 220_000 },
    },
  });
});

test('it lets a player start exactly where the world map lets them travel', () => {
  const example = setupTest();
  const core = rules.createCore();

  const cells = Array.from({ length: 81 }, (_, index) => [
    (index % 9) - 4,
    Math.floor(index / 9) - 4,
  ]);

  const starts = Array.from({ length: 40 }, (_, mapSeed) => {
    const cleared = new Set(
      cells
        .filter(([x = 0, y = 0]) => buildCoordHashUnit(mapSeed, x, y, 0) < 0.1)
        .map(([x, y]) => `${x}_${y}`),
    );

    const input: ApplyInput = {
      ...example.input,
      mapSeed,
      records: { read: (key) => ({ shape: 1, starts: 0, isCleared: cleared.has(key.id) }) },
    };

    return cells.map(([x, y]) => {
      const nodeID = `${x}_${y}`;
      const body = { ...example.tap.body, run: { ...example.tap.body.run, nodeID } };
      const draft = rules.completeDraft(input, core, { ...example.tap, body });
      const answer = rules.applyEntry(input, core, draft);

      return {
        allowed: isNodeSelectable(mapSeed, cleared, nodeID),
        answer: answer.kind === 'refused' ? answer.reason : answer.kind,
      };
    });
  }).flat();

  expect(new Set(starts.map((start) => `${start.allowed} ${start.answer}`))).toStrictEqual(
    new Set(['true applied', 'false not-reachable']),
  );
});

test('it rejects a different stored shape', () => {
  expect(() => rules.readCore({ ...rules.createCore(), shape: 2, openStage: null })).toThrow();

  expect(() =>
    rules.readRecord({ kind: 'node', id: '0_0' }, { shape: 2, starts: 1, isCleared: false }),
  ).toThrow();
});

test('it pays once and uses the same outcome from a running stage and a fresh replay', () => {
  const input = setupTest().input;
  const tap = setupTest().tap;
  const core = rules.createCore();
  const open = rules.applyEntry(input, core, rules.completeDraft(input, core, tap));

  if (open.kind !== 'applied' || !open.core.openStage) {
    throw new Error('Expected an open stage');
  }

  const stage = rules.createStage(open.core.openStage.input);

  stage.advance(1500);

  const close = {
    kind: 'close-stage',
    body: { stageID: '0_0:0:0', end: 'left', atMs: 8_000_000, lastStepID: null },
  };

  const context = { ...input, records: { read: () => open.puts[0]?.value } };
  const answer = rules.applyEntry({ ...context, stage }, open.core, close);

  expect(answer).toStrictEqual(rules.applyEntry(context, open.core, close));

  expect(answer).toStrictEqual({
    kind: 'applied',
    core: { shape: 1, xp: 45, playedMs: 7501, openStage: null },
    playedMs: 2501,
    puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 1, starts: 1, isCleared: true } }],
    pay: {
      marks: [],
      drops: [{ enemy: 'wolf', count: 2 }],
      figures: [{ name: 'fight/kills', subject: 'wolf', amount: 2 }],
    },
  });

  if (answer.kind !== 'applied') {
    throw new Error('Expected a win');
  }

  expect(rules.applyEntry(context, answer.core, close)).toStrictEqual({
    kind: 'refused',
    reason: 'stage-not-open',
  });
});

test('it replays an earlier leave even if the device already advanced past it', () => {
  const example = setupTest();
  const core = rules.createCore();

  const open = rules.applyEntry(
    example.input,
    core,
    rules.completeDraft(example.input, core, example.tap),
  );

  if (open.kind !== 'applied' || !open.core.openStage) {
    throw new Error('Expected a stage');
  }

  const stage = rules.createStage(open.core.openStage.input);

  stage.advance(2501);

  const close = {
    kind: 'close-stage',
    body: { stageID: '0_0:0:0', end: 'left', atMs: 1, lastStepID: null },
  };

  expect(rules.applyEntry({ ...example.input, stage }, open.core, close)).toStrictEqual(
    rules.applyEntry(example.input, open.core, close),
  );
});

test('it leaves the device stage and its pending steps untouched on refusal', () => {
  const example = setupTest();
  const input = example.input;
  const tap = example.tap;
  const core = rules.createCore();
  const open = rules.applyEntry(input, core, rules.completeDraft(input, core, tap));

  if (open.kind !== 'applied' || !open.core.openStage) {
    throw new Error('Expected a stage');
  }

  const stage = rules.createStage(open.core.openStage.input);
  const before = stage.readSnapshot();

  const close = {
    kind: 'close-stage',
    body: { stageID: '0_0:0:0', lastStepID: null, end: 'ended', atMs: 1500 },
  };

  expect(rules.applyEntry({ ...input, stage }, open.core, close)).toStrictEqual({
    kind: 'refused',
    reason: 'stage-not-over',
  });

  expect(stage.readSnapshot()).toStrictEqual(before);
  expect(stage.advance(1500)).toHaveLength(1);
});

test('it never writes unreadable start counts or played time', () => {
  const example = setupTest();
  const input = example.input;
  const tap = example.tap;
  const core = rules.createCore();
  const body = rules.completeDraft(input, core, tap);
  const max = Number.MAX_SAFE_INTEGER;
  const records = { read: () => ({ shape: 1, starts: max, isCleared: false }) };

  expect(() => rules.applyEntry({ ...input, records }, core, body)).toThrow(RangeError);
  expect(() => rules.applyEntry(input, { ...core, playedMs: max }, body)).toThrow(RangeError);

  const opened = rules.applyEntry(input, { ...core, playedMs: max - 5000 }, body);

  if (opened.kind !== 'applied') {
    throw new Error('Expected start');
  }

  expect(() =>
    rules.applyEntry(input, opened.core, {
      kind: 'close-stage',
      body: { stageID: '0_0:0:0', lastStepID: null, end: 'left', atMs: 10 },
    }),
  ).toThrow(RangeError);
});
